use std::collections::HashMap;
use std::f64::consts::PI;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use log::warn;
use reqwest::Url;
use rusqlite::{Row, params};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::clips::is_https;
use crate::database::{Database, query_all};

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Place {
    pub id: String,
    #[serde(flatten)]
    pub details: NewPlace,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct NewPlace {
    pub latitude: f64,
    pub longitude: f64,
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub date: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    #[serde(default)]
    pub links: Vec<Link>,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Link {
    pub url: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Pin {
    pub id: String,
    pub page: String,
    pub latitude: f64,
    pub longitude: f64,
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub date: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub picture: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(untagged)]
pub enum TileEntry {
    Place(Pin),
    Cluster {
        latitude: f64,
        longitude: f64,
        count: u32,
    },
}

pub fn mercator(latitude: f64, longitude: f64) -> (f64, f64) {
    let latitude = latitude.clamp(-85.0511, 85.0511).to_radians();
    let x = (longitude + 180.0) / 360.0;
    let y = (1.0 - (latitude.tan() + 1.0 / latitude.cos()).ln() / PI) / 2.0;
    (x.clamp(0.0, 0.999_999_999), y.clamp(0.0, 0.999_999_999))
}

#[derive(Debug, PartialEq)]
pub enum PlaceError {
    Invalid,
    Full,
    Unknown,
    NotSaved,
}

fn not_saved(error: rusqlite::Error) -> PlaceError {
    warn!("failed to save a place: {error:#}");
    PlaceError::NotSaved
}

fn text(text: Option<String>, max: usize) -> Result<Option<String>, PlaceError> {
    let text = text
        .map(|text| text.trim().to_string())
        .filter(|text| !text.is_empty());
    match text {
        Some(text) if text.chars().count() > max => Err(PlaceError::Invalid),
        text => Ok(text),
    }
}

fn is_date(date: &str) -> bool {
    let bytes = date.as_bytes();
    if bytes.len() != 10 || bytes[4] != b'-' || bytes[7] != b'-' {
        return false;
    }
    let number = |text: &str| {
        text.bytes()
            .all(|byte| byte.is_ascii_digit())
            .then(|| text.parse::<u32>().ok())
            .flatten()
    };
    let (Some(year), Some(month), Some(day)) =
        (number(&date[..4]), number(&date[5..7]), number(&date[8..]))
    else {
        return false;
    };
    let leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
    let days = match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if leap => 29,
        2 => 28,
        _ => return false,
    };
    year >= 1900 && (1..=days).contains(&day)
}

impl NewPlace {
    pub fn normalize(self) -> Result<Self, PlaceError> {
        if !(-90.0..=90.0).contains(&self.latitude) || !(-180.0..=180.0).contains(&self.longitude) {
            return Err(PlaceError::Invalid);
        }
        let name = text(Some(self.name), 100)?.ok_or(PlaceError::Invalid)?;
        let date = text(self.date, 10)?;
        if date.as_deref().is_some_and(|date| !is_date(date)) {
            return Err(PlaceError::Invalid);
        }
        let links = self
            .links
            .into_iter()
            .map(|link| {
                Ok(Link {
                    url: link.url.trim().to_string(),
                    description: text(link.description, 100)?,
                })
            })
            .filter(|link| link.as_ref().map_or(true, |link| !link.url.is_empty()))
            .collect::<Result<Vec<Link>, PlaceError>>()?;
        if links.len() > 10
            || links
                .iter()
                .any(|link| link.url.chars().count() > 500 || !is_https(&link.url))
        {
            return Err(PlaceError::Invalid);
        }
        Ok(Self {
            latitude: self.latitude,
            longitude: self.longitude,
            name,
            date,
            text: text(self.text, 1000)?,
            links,
        })
    }
}

pub fn picture(links: &[Link]) -> Option<String> {
    links
        .iter()
        .filter_map(|link| Url::parse(&link.url).ok())
        .find(|url| {
            let path = url.path().to_ascii_lowercase();
            url.scheme() == "https"
                && [".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"]
                    .iter()
                    .any(|end| path.ends_with(end))
        })
        .map(String::from)
}

fn links(row: &Row, column: usize) -> rusqlite::Result<Vec<Link>> {
    Ok(serde_json::from_str(&row.get::<_, String>(column)?).unwrap_or_default())
}

fn pin(row: &Row) -> rusqlite::Result<Pin> {
    Ok(Pin {
        id: row.get(0)?,
        page: row.get(1)?,
        latitude: row.get(2)?,
        longitude: row.get(3)?,
        name: row.get(4)?,
        date: None,
        picture: None,
    })
}

type Kept<T> = (Instant, Arc<Vec<T>>);

pub struct Places {
    database: Arc<Database>,
    kept: Duration,
    tiles: Mutex<HashMap<(u8, u32, u32), Kept<TileEntry>>>,
    latest: Mutex<Option<Kept<Pin>>>,
}

impl Places {
    pub fn new(database: Arc<Database>) -> Self {
        Self {
            database,
            kept: Duration::from_secs(60),
            tiles: Mutex::new(HashMap::new()),
            latest: Mutex::new(None),
        }
    }

    pub fn tile(&self, z: u8, x: u32, y: u32) -> Option<Arc<Vec<TileEntry>>> {
        if z > 18 || x >= 1 << z || y >= 1 << z {
            return None;
        }
        let mut tiles = self.tiles.lock().unwrap();
        if let Some((at, entries)) = tiles.get(&(z, x, y))
            && at.elapsed() < self.kept
        {
            return Some(entries.clone());
        }
        let size = f64::from(1u32 << z);
        let bounds = [
            f64::from(x) / size,
            f64::from(x + 1) / size,
            f64::from(y) / size,
            f64::from(y + 1) / size,
        ];
        let entries: Vec<TileEntry> = if z == 18 {
            query_all(
                &self.database.lock(),
                "SELECT id, page, latitude, longitude, name, links FROM places
                 WHERE x >= ?1 AND x < ?2 AND y >= ?3 AND y < ?4 LIMIT 100",
                bounds,
                |row| {
                    Ok(TileEntry::Place(Pin {
                        picture: picture(&links(row, 5)?),
                        ..pin(row)?
                    }))
                },
                "read places",
            )
        } else {
            let database = self.database.lock();
            let mut entries: Vec<TileEntry> = query_all(
                &database,
                "SELECT id, page, avg(latitude), avg(longitude), name, count(*) FROM places
                 WHERE x >= ?1 AND x < ?2 AND y >= ?3 AND y < ?4
                 GROUP BY CAST(x * ?5 AS INTEGER), CAST(y * ?5 AS INTEGER)",
                params![bounds[0], bounds[1], bounds[2], bounds[3], size * 8.0],
                |row| {
                    let count: u32 = row.get(5)?;
                    Ok(if count == 1 {
                        TileEntry::Place(pin(row)?)
                    } else {
                        TileEntry::Cluster {
                            latitude: row.get(2)?,
                            longitude: row.get(3)?,
                            count,
                        }
                    })
                },
                "read places",
            );
            let ids: Vec<&str> = entries
                .iter()
                .filter_map(|entry| match entry {
                    TileEntry::Place(pin) => Some(pin.id.as_str()),
                    TileEntry::Cluster { .. } => None,
                })
                .collect();
            let pictures: HashMap<String, Option<String>> = query_all(
                &database,
                "SELECT id, links FROM places WHERE id IN (SELECT value FROM json_each(?1))",
                [serde_json::to_string(&ids).unwrap_or_default()],
                |row| Ok((row.get(0)?, picture(&links(row, 1)?))),
                "read places",
            );
            for entry in &mut entries {
                if let TileEntry::Place(pin) = entry {
                    pin.picture = pictures.get(&pin.id).cloned().flatten();
                }
            }
            entries
        };
        let entries = Arc::new(entries);
        if tiles.len() >= 10000 {
            tiles.clear();
        }
        tiles.insert((z, x, y), (Instant::now(), entries.clone()));
        Some(entries)
    }

    pub fn latest(&self) -> Arc<Vec<Pin>> {
        let mut latest = self.latest.lock().unwrap();
        if let Some((at, pins)) = latest.as_ref()
            && at.elapsed() < self.kept
        {
            return pins.clone();
        }
        let pins: Arc<Vec<Pin>> = Arc::new(query_all(
            &self.database.lock(),
            "SELECT id, page, latitude, longitude, name, links, date FROM places
             ORDER BY date DESC, rowid DESC LIMIT 50",
            [],
            |row| {
                Ok(Pin {
                    date: row.get(6)?,
                    picture: picture(&links(row, 5)?),
                    ..pin(row)?
                })
            },
            "read places",
        ));
        *latest = Some((Instant::now(), pins.clone()));
        pins
    }

    pub fn list(&self, page: &str) -> Vec<Place> {
        query_all(
            &self.database.lock(),
            "SELECT id, latitude, longitude, name, date, text, links FROM places
             WHERE page = ?1 ORDER BY date IS NULL, date DESC, rowid DESC",
            [page],
            |row| {
                Ok(Place {
                    id: row.get(0)?,
                    details: NewPlace {
                        latitude: row.get(1)?,
                        longitude: row.get(2)?,
                        name: row.get(3)?,
                        date: row.get(4)?,
                        text: row.get(5)?,
                        links: links(row, 6)?,
                    },
                })
            },
            "read places",
        )
    }

    pub fn any(&self, page: &str) -> bool {
        self.database
            .lock()
            .query_row(
                "SELECT EXISTS (SELECT 1 FROM places WHERE page = ?1)",
                [page],
                |row| row.get(0),
            )
            .unwrap_or_else(|error| {
                warn!("failed to read places: {error:#}");
                false
            })
    }

    pub fn add(&self, page: &str, place: NewPlace) -> Result<Place, PlaceError> {
        let details = place.normalize()?;
        let (x, y) = mercator(details.latitude, details.longitude);
        let id = Uuid::new_v4().to_string();
        let database = self.database.lock();
        let full = database
            .query_row(
                "SELECT count(*) >= 500 FROM places WHERE page = ?1",
                [page],
                |row| row.get(0),
            )
            .map_err(not_saved)?;
        if full {
            return Err(PlaceError::Full);
        }
        database
            .execute(
                "INSERT INTO places (id, page, latitude, longitude, name, date, text, links, x, y)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
                params![
                    id,
                    page,
                    details.latitude,
                    details.longitude,
                    details.name,
                    details.date,
                    details.text,
                    serde_json::to_string(&details.links).unwrap(),
                    x,
                    y
                ],
            )
            .map_err(not_saved)?;
        Ok(Place { id, details })
    }

    pub fn update(&self, page: &str, id: &str, place: NewPlace) -> Result<Place, PlaceError> {
        let details = place.normalize()?;
        let (x, y) = mercator(details.latitude, details.longitude);
        let changed = self
            .database
            .lock()
            .execute(
                "UPDATE places SET latitude = ?3, longitude = ?4, name = ?5, date = ?6, text = ?7,
                 links = ?8, x = ?9, y = ?10 WHERE page = ?1 AND id = ?2",
                params![
                    page,
                    id,
                    details.latitude,
                    details.longitude,
                    details.name,
                    details.date,
                    details.text,
                    serde_json::to_string(&details.links).unwrap(),
                    x,
                    y
                ],
            )
            .map_err(not_saved)?;
        if changed == 0 {
            return Err(PlaceError::Unknown);
        }
        Ok(Place {
            id: id.to_string(),
            details,
        })
    }

    pub fn remove(&self, page: &str, id: &str) -> Result<(), PlaceError> {
        let removed = self
            .database
            .lock()
            .execute("DELETE FROM places WHERE page = ?1 AND id = ?2", [page, id])
            .map_err(not_saved)?;
        if removed == 0 {
            return Err(PlaceError::Unknown);
        }
        Ok(())
    }
}

#[cfg(test)]
#[path = "tests/places.rs"]
mod tests;
