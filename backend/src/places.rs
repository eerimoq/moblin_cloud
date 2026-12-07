use std::sync::Arc;

use log::warn;
use rusqlite::params;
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

pub struct Places {
    database: Arc<Database>,
}

impl Places {
    pub fn new(database: Arc<Database>) -> Self {
        Self { database }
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
                        links: serde_json::from_str(&row.get::<_, String>(6)?).unwrap_or_default(),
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
                "INSERT INTO places (id, page, latitude, longitude, name, date, text, links)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                params![
                    id,
                    page,
                    details.latitude,
                    details.longitude,
                    details.name,
                    details.date,
                    details.text,
                    serde_json::to_string(&details.links).unwrap()
                ],
            )
            .map_err(not_saved)?;
        Ok(Place { id, details })
    }

    pub fn update(&self, page: &str, id: &str, place: NewPlace) -> Result<Place, PlaceError> {
        let details = place.normalize()?;
        let changed = self
            .database
            .lock()
            .execute(
                "UPDATE places SET latitude = ?3, longitude = ?4, name = ?5, date = ?6, text = ?7,
                 links = ?8 WHERE page = ?1 AND id = ?2",
                params![
                    page,
                    id,
                    details.latitude,
                    details.longitude,
                    details.name,
                    details.date,
                    details.text,
                    serde_json::to_string(&details.links).unwrap()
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
