use std::collections::{HashMap, HashSet};
use std::f64::consts::PI;
use std::sync::{Arc, LazyLock, Mutex};
use std::time::{Duration, Instant};

use log::warn;
use reqwest::Url;
use rusqlite::types::Value;
use rusqlite::{Connection, OptionalExtension, Row, params, params_from_iter};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::auto_clips::hand_over;
use crate::clips::{is_https, is_kick_thumbnail, kick_clip, twitch_slug};
use crate::database::{Database, query_all, query_one};
use crate::deliveries::now;
use crate::youtube;
use crate::zones;

pub const LINK_DESCRIPTION: usize = 100;

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Place {
    pub id: String,
    pub public: bool,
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
    #[serde(rename = "endDate", default, skip_serializing_if = "Option::is_none")]
    pub end_date: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    #[serde(default)]
    pub picture: Option<String>,
    #[serde(default)]
    pub links: Vec<Link>,
    #[serde(default)]
    pub spots: Vec<Spot>,
    #[serde(default)]
    pub tags: Vec<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct SavedClip {
    pub slug: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub thumbnail: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    #[serde(default)]
    pub removed: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct SavedPlace {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub public: bool,
    #[serde(rename = "updatedAt", default)]
    pub updated_at: u64,
    #[serde(flatten)]
    pub details: NewPlace,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub clips: Vec<SavedClip>,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Spot {
    pub latitude: f64,
    pub longitude: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub picture: Option<String>,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Link {
    pub url: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub spot: Option<usize>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub thumbnail: Option<String>,
}

fn link_picture(link: &Link, clips: &HashMap<String, String>) -> Option<String> {
    if let Some(slug) = twitch_slug(&link.url) {
        return clips.get(&slug).cloned();
    }
    youtube::video_id(&link.url)
        .map(|video| format!("https://i.ytimg.com/vi/{video}/mqdefault.jpg"))
        .or_else(|| link.thumbnail.clone())
}

pub const CURRENT: &str = "places.public AND places.starts_at <= ?1 + 43200
    AND places.ends_at > ?1 - 86400
    ORDER BY places.starts_at <= ?1 AND places.ends_at > ?1 DESC,
        places.date DESC, places.rowid DESC";

fn span(details: &NewPlace) -> (Option<i64>, Option<i64>) {
    details
        .date
        .as_deref()
        .and_then(|date| {
            zones::span(
                details.latitude,
                details.longitude,
                date,
                details.end_date.as_deref(),
            )
        })
        .unzip()
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Summary {
    pub id: String,
    pub name: String,
    pub latitude: f64,
    pub longitude: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub date: Option<String>,
    #[serde(rename = "endDate", skip_serializing_if = "Option::is_none")]
    pub end_date: Option<String>,
    pub public: bool,
    #[serde(rename = "hasPicture")]
    pub has_picture: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Feed {
    pub places: Vec<Summary>,
    pub more: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub current: Option<Summary>,
}

#[derive(Serialize)]
struct Listed {
    id: String,
    latitude: f64,
    longitude: f64,
    name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    date: Option<String>,
    #[serde(rename = "endDate", skip_serializing_if = "Option::is_none")]
    end_date: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    text: Option<String>,
    picture: Option<String>,
    #[serde(rename = "updatedAt")]
    updated_at: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    public: Option<bool>,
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
    #[serde(rename = "endDate", skip_serializing_if = "Option::is_none")]
    pub end_date: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub picture: Option<String>,
    #[serde(rename = "updatedAt", skip_serializing_if = "Option::is_none")]
    pub updated_at: Option<u64>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(untagged)]
pub enum TileEntry {
    Place(Pin),
    Cluster {
        latitude: f64,
        longitude: f64,
        count: u32,
        south: f64,
        west: f64,
        north: f64,
        east: f64,
        #[serde(rename = "updatedAt")]
        updated_at: u64,
        pages: Vec<String>,
    },
}

pub fn mercator(latitude: f64, longitude: f64) -> (f64, f64) {
    let latitude = latitude.clamp(-85.0511, 85.0511).to_radians();
    let x = (longitude + 180.0) / 360.0;
    let y = (1.0 - (latitude.tan() + 1.0 / latitude.cos()).ln() / PI) / 2.0;
    (x.clamp(0.0, 0.999_999_999), y.clamp(0.0, 0.999_999_999))
}

fn spread(value: u32) -> i64 {
    (0..20)
        .map(|bit| i64::from(value >> bit & 1) << (2 * bit))
        .sum()
}

fn cells(level: u8, x: u32, y: u32) -> [i64; 2] {
    let shift = 2 * (20 - level);
    let start = (spread(x) | spread(y) << 1) << shift;
    [start, start + (1 << shift)]
}

pub fn cell(latitude: f64, longitude: f64) -> i64 {
    let (x, y) = mercator(latitude, longitude);
    cells(20, (x * 1_048_576.0) as u32, (y * 1_048_576.0) as u32)[0]
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Hash)]
pub struct Days {
    pub from: Option<String>,
    pub to: Option<String>,
    pub after: Option<String>,
}

impl Days {
    fn any(&self) -> bool {
        self.from.is_some() || self.to.is_some() || self.after.is_some()
    }

    fn soonest_first(&self) -> bool {
        self.after.is_some()
    }

    fn kept(&self) -> bool {
        self.from.is_none() && (self.to.is_none() || self.after.is_none())
    }

    fn places(&self, verified: bool) -> &'static str {
        if self.after.is_some() {
            "places INDEXED BY places_date_cell"
        } else if verified {
            "places INDEXED BY places_verified_cell"
        } else {
            "places"
        }
    }

    fn values(&self) -> impl Iterator<Item = Value> {
        [&self.to, &self.from, &self.after]
            .into_iter()
            .flatten()
            .cloned()
            .map(Value::from)
    }

    fn within(&self, tags: usize) -> String {
        let mut parameter = tags + 3;
        let mut within = String::new();
        if self.to.is_some() {
            within += &if self.from.is_some() || self.after.is_some() {
                format!(" AND date <= ?{parameter}")
            } else {
                format!(" AND (date IS NULL OR date <= ?{parameter})")
            };
            parameter += 1;
        }
        if self.from.is_some() {
            within += &format!(" AND coalesce(end_date, date) >= ?{parameter}");
            parameter += 1;
        }
        if self.after.is_some() {
            within += &format!(" AND date > ?{parameter}");
        }
        within
    }
}

fn source(tags: &[String], days: &Days, verified: bool) -> String {
    let within = days.within(tags.len()) + if verified { " AND verified = 1" } else { "" };
    if tags.is_empty() {
        return format!(
            "{} WHERE cell >= ?1 AND cell < ?2{within}",
            days.places(verified)
        );
    }
    if others(tags) == 0 {
        let countries = (0..tags.len())
            .map(|index| {
                format!(
                    "SELECT place, cell FROM place_tags
                     WHERE tag = ?{} AND cell >= ?1 AND cell < ?2",
                    index + 3
                )
            })
            .collect::<Vec<_>>()
            .join(" UNION ");
        return format!(
            "(SELECT place FROM ({countries} ORDER BY cell LIMIT 1000))
             JOIN places ON id = place WHERE true{within}"
        );
    }
    let others = tag_filter(tags, 1);
    format!(
        "(SELECT place FROM place_tags WHERE tag = ?3 AND cell >= ?1 AND cell < ?2 LIMIT 1000)
         JOIN places ON id = place WHERE true{others}{within}"
    )
}

fn others(tags: &[String]) -> usize {
    tags.iter()
        .filter(|tag| !COUNTRIES.contains(tag.as_str()))
        .count()
}

fn tag_filter(tags: &[String], skipped: usize) -> String {
    let others = others(tags);
    let mut filter: String = (skipped..others)
        .map(|index| {
            format!(
                " AND EXISTS (SELECT 1 FROM place_tags WHERE place = id AND tag = ?{})",
                index + 3
            )
        })
        .collect();
    if others < tags.len() {
        let countries = (others..tags.len())
            .map(|index| format!("?{}", index + 3))
            .collect::<Vec<_>>()
            .join(", ");
        filter += &format!(
            " AND EXISTS (SELECT 1 FROM place_tags WHERE place = id AND tag IN ({countries}))"
        );
    }
    filter
}

fn dated(row: &Row) -> rusqlite::Result<(i64, Pin)> {
    Ok((
        row.get(7)?,
        Pin {
            date: row.get(6)?,
            end_date: row.get(8)?,
            picture: row.get(5)?,
            updated_at: row.get(9)?,
            ..pin(row)?
        },
    ))
}

#[derive(Debug, PartialEq)]
pub enum PlaceError {
    Invalid,
    InvalidAt(usize),
    Full(usize),
    Undated,
    Unknown,
    NotSaved,
    NoCurrent,
    Pictured,
}

#[derive(Debug, Default, PartialEq)]
pub struct Published {
    pub changed: usize,
    pub undated: usize,
}

impl From<rusqlite::Error> for PlaceError {
    fn from(error: rusqlite::Error) -> Self {
        warn!("failed to save a place: {error:#}");
        Self::NotSaved
    }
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

fn image(picture: Option<String>) -> Result<Option<String>, PlaceError> {
    let picture = text(picture, 500)?;
    if picture.as_deref().is_some_and(|picture| {
        !Url::parse(picture)
            .is_ok_and(|url| is_image(&url) && !url.path().to_ascii_lowercase().ends_with(".gif"))
    }) {
        return Err(PlaceError::Invalid);
    }
    Ok(picture)
}

pub fn tag_key(tag: &str) -> String {
    tag.trim()
        .trim_start_matches('#')
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

fn tags(tags: Vec<String>) -> Result<Vec<String>, PlaceError> {
    let mut cleaned: Vec<String> = Vec::new();
    for tag in tags {
        let tag = tag_key(&tag);
        if tag.is_empty() || cleaned.contains(&tag) {
            continue;
        }
        if tag.chars().count() > 30 || cleaned.len() == 10 {
            return Err(PlaceError::Invalid);
        }
        cleaned.push(tag);
    }
    Ok(cleaned)
}

pub fn is_date(date: &str) -> bool {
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

fn on_map(latitude: f64, longitude: f64) -> bool {
    (-90.0..=90.0).contains(&latitude) && (-180.0..=180.0).contains(&longitude)
}

impl NewPlace {
    pub fn normalize(self) -> Result<Self, PlaceError> {
        if !on_map(self.latitude, self.longitude) {
            return Err(PlaceError::Invalid);
        }
        let name = text(Some(self.name), 100)?.ok_or(PlaceError::Invalid)?;
        let date = text(self.date, 10)?;
        if date.as_deref().is_some_and(|date| !is_date(date)) {
            return Err(PlaceError::Invalid);
        }
        let end_date = text(self.end_date, 10)?;
        if end_date
            .as_deref()
            .is_some_and(|end| !is_date(end) || date.as_deref().is_none_or(|date| end < date))
        {
            return Err(PlaceError::Invalid);
        }
        let end_date = end_date.filter(|end| Some(end) != date.as_ref());
        let picture = image(self.picture)?;
        let spots = self
            .spots
            .into_iter()
            .map(|spot| {
                if !on_map(spot.latitude, spot.longitude) {
                    return Err(PlaceError::Invalid);
                }
                Ok(Spot {
                    name: text(spot.name, 100)?,
                    picture: image(spot.picture)?,
                    ..spot
                })
            })
            .collect::<Result<Vec<Spot>, PlaceError>>()?;
        if spots.len() > 10 {
            return Err(PlaceError::Invalid);
        }
        let links = self
            .links
            .into_iter()
            .map(|link| {
                if link.spot.is_some_and(|spot| spot >= spots.len()) {
                    return Err(PlaceError::Invalid);
                }
                let url = link.url.trim().to_string();
                Ok(Link {
                    thumbnail: link.thumbnail.filter(|thumbnail| {
                        kick_clip(&url).is_some() && is_kick_thumbnail(thumbnail)
                    }),
                    url,
                    description: text(link.description, LINK_DESCRIPTION)?,
                    spot: link.spot,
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
            end_date,
            text: text(self.text, 1000)?,
            picture,
            links,
            spots,
            tags: tags(self.tags)?,
        })
    }
}

pub fn is_image(url: &Url) -> bool {
    let path = url.path().to_ascii_lowercase();
    url.scheme() == "https"
        && [".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"]
            .iter()
            .any(|end| path.ends_with(end))
}

pub fn first_image(links: &str) -> Option<String> {
    serde_json::from_str::<Vec<Link>>(links)
        .unwrap_or_default()
        .iter()
        .filter_map(|link| Url::parse(&link.url).ok())
        .find(is_image)
        .map(String::from)
}

fn summary(row: &Row) -> rusqlite::Result<Summary> {
    Ok(Summary {
        id: row.get(0)?,
        name: row.get(1)?,
        date: row.get(2)?,
        end_date: row.get(3)?,
        public: row.get(4)?,
        latitude: row.get(5)?,
        longitude: row.get(6)?,
        has_picture: row.get(7)?,
    })
}

fn pin(row: &Row) -> rusqlite::Result<Pin> {
    Ok(Pin {
        id: row.get(0)?,
        page: row.get(1)?,
        latitude: row.get(2)?,
        longitude: row.get(3)?,
        name: row.get(4)?,
        date: None,
        end_date: None,
        picture: None,
        updated_at: None,
    })
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct TagCount {
    pub tag: String,
    pub count: u32,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Country {
    pub tag: String,
    pub streamers: u32,
    pub count: u32,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub more: bool,
    #[serde(rename = "updatedAt")]
    pub updated_at: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub date: Option<String>,
    pub south: f64,
    pub west: f64,
    pub north: f64,
    pub east: f64,
}

static COUNTRIES: LazyLock<HashSet<&str>> =
    LazyLock::new(|| include_str!("countries.txt").lines().collect());

static COUNTRY_CODES: LazyLock<HashMap<&str, &str>> = LazyLock::new(|| {
    include_str!("country_codes.txt")
        .lines()
        .filter_map(|line| line.split_once(' '))
        .collect()
});

pub fn country_tag(code: &str) -> Option<String> {
    COUNTRY_CODES
        .get(code.to_ascii_uppercase().as_str())
        .map(|tag| tag.to_string())
}

static COUNTRY_TAGS: LazyLock<String> = LazyLock::new(|| {
    serde_json::to_string(&include_str!("countries.txt").lines().collect::<Vec<_>>()).unwrap()
});

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Traveler {
    pub page: String,
    pub count: u32,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub more: bool,
    #[serde(rename = "updatedAt")]
    pub updated_at: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub date: Option<String>,
    pub south: f64,
    pub west: f64,
    pub north: f64,
    pub east: f64,
}

#[derive(Default)]
struct Travelers {
    soonest: bool,
    seen: HashSet<String>,
    pages: HashMap<String, Traveler>,
}

impl Travelers {
    fn add(&mut self, place: &Pin, more: bool) -> bool {
        if !self.seen.insert(place.id.clone()) {
            return false;
        }
        self.count(&place.page, place, more);
        true
    }

    fn count(&mut self, key: &str, place: &Pin, more: bool) {
        let updated_at = place.updated_at.unwrap_or_default();
        let Some(traveler) = self.pages.get_mut(key) else {
            self.pages.insert(
                key.to_string(),
                Traveler {
                    page: key.to_string(),
                    count: 1,
                    more,
                    updated_at,
                    date: place.date.clone(),
                    south: place.latitude,
                    west: place.longitude,
                    north: place.latitude,
                    east: place.longitude,
                },
            );
            return;
        };
        traveler.count += 1;
        traveler.more |= more;
        traveler.updated_at = traveler.updated_at.max(updated_at);
        if place.date.is_some()
            && (traveler.date.is_none() || (place.date < traveler.date) == self.soonest)
        {
            traveler.date = place.date.clone();
        }
        traveler.south = traveler.south.min(place.latitude);
        traveler.west = traveler.west.min(place.longitude);
        traveler.north = traveler.north.max(place.latitude);
        traveler.east = traveler.east.max(place.longitude);
    }

    fn first(self, updated: bool) -> Vec<Traveler> {
        let mut travelers = self.ordered(updated);
        travelers.truncate(50);
        travelers
    }

    fn ordered(self, updated: bool) -> Vec<Traveler> {
        let mut travelers: Vec<Traveler> = self.pages.into_values().collect();
        travelers.sort_by(|first, second| {
            let order = if updated {
                second.updated_at.cmp(&first.updated_at)
            } else if self.soonest {
                (first.date.is_none(), &first.date).cmp(&(second.date.is_none(), &second.date))
            } else {
                second.date.cmp(&first.date)
            };
            order.then_with(|| first.page.cmp(&second.page))
        });
        travelers
    }
}

#[derive(Debug, PartialEq, Serialize)]
pub struct Tile {
    pub places: Vec<TileEntry>,
    pub tags: Vec<TagCount>,
}

type Kept = HashMap<(u8, u32, u32, Vec<String>, Days, bool), (Instant, Arc<Tile>)>;

#[derive(Debug, PartialEq, Serialize)]
pub struct Latest {
    pub latest: Vec<Pin>,
    pub travelers: Vec<Traveler>,
    pub countries: Vec<Country>,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct View {
    west: f64,
    south: f64,
    east: f64,
    north: f64,
}

impl View {
    pub fn new(west: f64, south: f64, east: f64, north: f64) -> Option<Self> {
        let longitude = -180.0..=180.0;
        let latitude = -90.0..=90.0;
        (longitude.contains(&west)
            && longitude.contains(&east)
            && latitude.contains(&south)
            && latitude.contains(&north)
            && south <= north)
            .then_some(Self {
                west,
                south,
                east,
                north,
            })
    }

    fn values(&self) -> impl Iterator<Item = Value> {
        [self.south, self.north, self.west, self.east]
            .into_iter()
            .map(Value::from)
    }

    fn inside(&self, first: usize) -> String {
        let (south, north, west, east) = (first, first + 1, first + 2, first + 3);
        let longitude = if self.west <= self.east {
            format!("longitude >= ?{west} AND longitude <= ?{east}")
        } else {
            format!("(longitude >= ?{west} OR longitude <= ?{east})")
        };
        format!(" AND latitude >= ?{south} AND latitude <= ?{north} AND {longitude}")
    }

    fn ranges(&self) -> Vec<[i64; 2]> {
        let (left, top) = mercator(self.north, self.west);
        let (right, bottom) = mercator(self.south, self.east);
        let (spans, width) = if self.west <= self.east {
            (vec![[left, right]], right - left)
        } else {
            (vec![[left, 1.0], [0.0, right]], 1.0 - left + right)
        };
        let size = width.max(bottom - top).max(1e-9);
        let level = (1.0 / size).log2().floor().clamp(0.0, 18.0) as u8;
        let count = 1u32 << level;
        let index = |at: f64| ((at * f64::from(count)) as u32).min(count - 1);
        let mut ranges = Vec::new();
        for span in spans {
            for x in index(span[0])..=index(span[1]) {
                for y in index(top)..=index(bottom) {
                    cover((level, x, y), level + 2, span, [top, bottom], &mut ranges);
                }
            }
        }
        ranges.sort_unstable();
        let mut merged: Vec<[i64; 2]> = Vec::new();
        for range in ranges {
            match merged.last_mut() {
                Some(last) if last[1] >= range[0] => last[1] = last[1].max(range[1]),
                _ => merged.push(range),
            }
        }
        merged
    }
}

fn cover(
    (level, x, y): (u8, u32, u32),
    deepest: u8,
    [left, right]: [f64; 2],
    [top, bottom]: [f64; 2],
    ranges: &mut Vec<[i64; 2]>,
) {
    let size = 1.0 / f64::from(1u32 << level);
    let (west, north) = (f64::from(x) * size, f64::from(y) * size);
    let (east, south) = (west + size, north + size);
    if west > right || east < left || north > bottom || south < top {
        return;
    }
    if (west >= left && east <= right && north >= top && south <= bottom)
        || level >= deepest
        || level == 20
    {
        ranges.push(cells(level, x, y));
        return;
    }
    for (column, row) in [(0, 0), (1, 0), (0, 1), (1, 1)] {
        cover(
            (level + 1, x * 2 + column, y * 2 + row),
            deepest,
            [left, right],
            [top, bottom],
            ranges,
        );
    }
}

fn tag_keys(tags: &[String]) -> Vec<String> {
    let mut tags: Vec<String> = tags
        .iter()
        .map(|tag| tag_key(tag))
        .filter(|tag| !tag.is_empty())
        .collect();
    tags.sort_unstable();
    tags.dedup();
    tags.truncate(5);
    tags.sort_by_key(|tag| COUNTRIES.contains(tag.as_str()));
    tags
}

fn newest(mut latest: Vec<(i64, Pin)>, days: &Days, updated: bool) -> Vec<Pin> {
    latest.sort_by(|first, second| {
        if updated {
            return (second.1.updated_at, second.0).cmp(&(first.1.updated_at, first.0));
        }
        let newest = (&second.1.date, second.0).cmp(&(&first.1.date, first.0));
        if days.soonest_first() {
            newest.reverse()
        } else {
            newest
        }
    });
    latest.dedup_by_key(|(position, _)| *position);
    latest.into_iter().take(50).map(|(_, pin)| pin).collect()
}

fn order(days: &Days, updated: bool) -> (&'static str, &'static str) {
    if updated {
        ("updated_at", " DESC")
    } else if days.soonest_first() {
        ("date", "")
    } else {
        ("date", " DESC")
    }
}

fn forget_clips(database: &Connection, id: &str) -> rusqlite::Result<()> {
    database.execute("DELETE FROM place_auto_clips WHERE place = ?1", [id])?;
    Ok(())
}

fn is_snapshot(database: &Connection, page: &str, id: &str, picture: &str) -> bool {
    database
        .query_row(
            "SELECT 1 FROM place_snapshots
             WHERE place = ?2 AND substr(?3, -length(key) - 1) = '/' || key
             AND ?3 = (SELECT picture FROM places WHERE page = ?1 AND id = ?2)",
            [page, id, picture],
            |_| Ok(()),
        )
        .optional()
        .unwrap_or_else(|error| {
            warn!("failed to read the snapshot of place {id}: {error:#}");
            None
        })
        .is_some()
}

fn set_tags(database: &Connection, id: &str, tags: &[String], cell: i64) -> rusqlite::Result<()> {
    database.execute("DELETE FROM place_tags WHERE place = ?1", [id])?;
    for (position, tag) in tags.iter().enumerate() {
        database.execute(
            "INSERT INTO place_tags (place, tag, position, cell) VALUES (?1, ?2, ?3, ?4)",
            params![id, tag, position, cell],
        )?;
    }
    Ok(())
}

pub fn saved(database: &Connection, page: &str) -> rusqlite::Result<Vec<SavedPlace>> {
    let mut clips: HashMap<String, Vec<SavedClip>> = HashMap::new();
    let mut statement = database.prepare(
        "SELECT place, slug, thumbnail, description, removed FROM place_auto_clips
         WHERE place IN (SELECT id FROM places WHERE page = ?1) ORDER BY place, slug",
    )?;
    let rows = statement.query_map([page], |row| {
        Ok((
            row.get::<_, String>(0)?,
            SavedClip {
                slug: row.get(1)?,
                thumbnail: row.get(2)?,
                description: row.get(3)?,
                removed: row.get(4)?,
            },
        ))
    })?;
    for row in rows {
        let (place, clip) = row?;
        clips.entry(place).or_default().push(clip);
    }
    database
        .prepare(
            "SELECT id, public, updated_at, latitude, longitude, name, date, end_date, text, picture,
                 links, spots, (
                     SELECT json_group_array(tag) FROM (
                         SELECT tag FROM place_tags WHERE place = places.id ORDER BY position
                     )
                 )
             FROM places WHERE page = ?1 ORDER BY rowid",
        )?
        .query_map([page], |row| {
            let id: String = row.get(0)?;
            let list = |index: usize| -> rusqlite::Result<&str> { row.get_ref(index)?.as_str().map_err(Into::into) };
            Ok(SavedPlace {
                clips: clips.remove(&id).unwrap_or_default(),
                id,
                public: row.get(1)?,
                updated_at: row.get(2)?,
                details: NewPlace {
                    latitude: row.get(3)?,
                    longitude: row.get(4)?,
                    name: row.get(5)?,
                    date: row.get(6)?,
                    end_date: row.get(7)?,
                    text: row.get(8)?,
                    picture: row.get(9)?,
                    links: serde_json::from_str(list(10)?).unwrap_or_default(),
                    spots: serde_json::from_str(list(11)?).unwrap_or_default(),
                    tags: serde_json::from_str(list(12)?).unwrap_or_default(),
                },
            })
        })?
        .collect()
}

fn add(
    database: &Connection,
    page: &str,
    id: &str,
    details: &NewPlace,
    mapped: bool,
    public: bool,
    updated_at: u64,
) -> rusqlite::Result<()> {
    let cell = if mapped {
        cell(details.latitude, details.longitude)
    } else {
        -1
    };
    let (starts_at, ends_at) = span(details);
    database.execute(
        "INSERT INTO places
         (id, page, latitude, longitude, name, date, text, links, cell, picture, end_date, spots,
          updated_at, verified, public, starts_at, ends_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?13, ?9, ?10, ?11, ?12,
                 coalesce((SELECT verified FROM accounts WHERE page_id = ?2), 0), ?14, ?15, ?16)",
        params![
            id,
            page,
            details.latitude,
            details.longitude,
            details.name,
            details.date,
            details.text,
            serde_json::to_string(&details.links).unwrap(),
            details.picture,
            details.end_date,
            serde_json::to_string(&details.spots).unwrap(),
            updated_at,
            cell,
            public,
            starts_at,
            ends_at
        ],
    )?;
    set_tags(database, id, &details.tags, cell)
}

pub fn replace(database: &Connection, page: &str, places: &[SavedPlace]) -> rusqlite::Result<()> {
    let (_, _, banned) = limits(database, page)?;
    for statement in [
        "DELETE FROM place_tags WHERE place IN (SELECT id FROM places WHERE page = ?1)",
        "DELETE FROM place_auto_clips WHERE place IN (SELECT id FROM places WHERE page = ?1)",
        "DELETE FROM places WHERE page = ?1",
    ] {
        database.execute(statement, [page])?;
    }
    for place in places {
        add(
            database,
            page,
            &place.id,
            &place.details,
            place.public && !banned,
            place.public,
            place.updated_at,
        )?;
        for clip in &place.clips {
            database.execute(
                "INSERT OR REPLACE INTO place_auto_clips (place, slug, thumbnail, description, removed)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                params![place.id, clip.slug, clip.thumbnail, clip.description, clip.removed],
            )?;
        }
    }
    database.execute(
        "UPDATE places SET picture = NULL WHERE page = ?1
         AND picture GLOB '*/places/' || id || '/' || ?2 || '.jpg'
         AND NOT EXISTS (
             SELECT 1 FROM place_snapshots WHERE place = places.id
             AND substr(places.picture, -length(key) - 1) = '/' || key
         )",
        [page, &"[0-9a-f]".repeat(32)],
    )?;
    Ok(())
}

fn limits(database: &Connection, page: &str) -> rusqlite::Result<(usize, usize, bool)> {
    let count = database.query_row(
        "SELECT count(*) FROM places WHERE page = ?1",
        [page],
        |row| row.get(0),
    )?;
    let (premium, banned): (bool, bool) = database.query_row(
        "SELECT coalesce((SELECT premium FROM accounts WHERE page_id = ?1), 0),
         coalesce((SELECT banned FROM accounts WHERE page_id = ?1), 0)",
        [page],
        |row| Ok((row.get(0)?, row.get(1)?)),
    )?;
    Ok((count, if premium { 2000 } else { 500 }, banned))
}

pub struct Places {
    database: Arc<Database>,
    kept: Duration,
    tiles: Mutex<Kept>,
}

impl Places {
    pub fn new(database: Arc<Database>) -> Self {
        Self {
            database,
            kept: Duration::from_secs(60),
            tiles: Mutex::new(HashMap::new()),
        }
    }

    pub fn tile(
        &self,
        (z, x, y): (u8, u32, u32),
        tags: &[String],
        days: &Days,
        verified: bool,
    ) -> Option<Arc<Tile>> {
        if z > 18 || x >= 1 << z || y >= 1 << z {
            return None;
        }
        let key = (z, x, y, tag_keys(tags), days.clone(), verified);
        if days.kept()
            && let Some((at, tile)) = self.tiles.lock().unwrap().get(&key)
            && at.elapsed() < self.kept
        {
            return Some(tile.clone());
        }
        let tags = &key.3;
        let within = |[start, end]: [i64; 2]| {
            params_from_iter(
                [Value::from(start), Value::from(end)]
                    .into_iter()
                    .chain(tags.iter().cloned().map(Value::from))
                    .chain(days.values()),
            )
        };
        let source = source(tags, days, verified);
        let sample = |database: &Connection, range: [i64; 2]| -> Vec<Pin> {
            query_all(
                database,
                &format!(
                    "SELECT id, page, latitude, longitude, name, picture, updated_at
                     FROM {source} LIMIT 100"
                ),
                within(range),
                |row| {
                    Ok(Pin {
                        picture: row.get(5)?,
                        updated_at: row.get(6)?,
                        ..pin(row)?
                    })
                },
                "read places",
            )
        };
        let database = self.database.read();
        let mut places = Vec::new();
        if z == 18 {
            let found = sample(&database, cells(18, x, y));
            places = found.into_iter().map(TileEntry::Place).collect();
        } else {
            for (column, row) in (0..8).flat_map(|column| (0..8).map(move |row| (column, row))) {
                let found = sample(&database, cells(z + 3, x * 8 + column, y * 8 + row));
                match found.as_slice() {
                    [] => {}
                    [place] => places.push(TileEntry::Place(place.clone())),
                    found => {
                        let count = found.len() as f64;
                        let mut cluster = (0.0, 0.0, 90.0, 180.0, -90.0, -180.0, 0);
                        let mut pages: Vec<String> = Vec::new();
                        for place in found {
                            if pages.len() < 2 && !pages.contains(&place.page) {
                                pages.push(place.page.clone());
                            }
                            cluster.0 += place.latitude;
                            cluster.1 += place.longitude;
                            cluster.2 = place.latitude.min(cluster.2);
                            cluster.3 = place.longitude.min(cluster.3);
                            cluster.4 = place.latitude.max(cluster.4);
                            cluster.5 = place.longitude.max(cluster.5);
                            cluster.6 = place.updated_at.unwrap_or_default().max(cluster.6);
                        }
                        places.push(TileEntry::Cluster {
                            latitude: cluster.0 / count,
                            longitude: cluster.1 / count,
                            count: found.len() as u32,
                            south: cluster.2,
                            west: cluster.3,
                            north: cluster.4,
                            east: cluster.5,
                            updated_at: cluster.6,
                            pages,
                        });
                    }
                }
            }
        }
        let range = cells(z, x, y);
        let counted = |row: &Row| {
            Ok(TagCount {
                tag: row.get(0)?,
                count: row.get(1)?,
            })
        };
        let tags = if days.any() {
            let within_days = days.within(0);
            let places = days.places(false);
            query_all(
                &database,
                &format!(
                    "SELECT tag, count(*) FROM (
                         SELECT tag FROM {places} CROSS JOIN place_tags ON place = id
                         WHERE places.cell >= ?1 AND places.cell < ?2{within_days}
                         LIMIT 5000
                     ) GROUP BY tag ORDER BY count(*) DESC, tag LIMIT 20"
                ),
                params_from_iter(
                    [Value::from(range[0]), Value::from(range[1])]
                        .into_iter()
                        .chain(days.values()),
                ),
                counted,
                "read tags",
            )
        } else {
            query_all(
                &database,
                "SELECT tag, count(*) FROM (
                     SELECT tag FROM place_tags WHERE cell >= ?1 AND cell < ?2 LIMIT 5000
                 ) GROUP BY tag ORDER BY count(*) DESC, tag LIMIT 20",
                range,
                counted,
                "read tags",
            )
        };
        drop(database);
        let tile = Arc::new(Tile { places, tags });
        if !days.kept() || (!key.3.is_empty() || days.any() || verified) && tile.places.is_empty() {
            return Some(tile);
        }
        let mut tiles = self.tiles.lock().unwrap();
        if tiles.len() >= 2000 {
            tiles.clear();
        }
        tiles.insert(key, (Instant::now(), tile.clone()));
        Some(tile)
    }

    pub fn latest(
        &self,
        view: View,
        tags: &[String],
        days: &Days,
        verified: bool,
        updated: bool,
    ) -> Latest {
        let tags = &tag_keys(tags);
        let inside = view.inside(3 + tags.len() + days.values().count());
        let parameters = |[start, end]: [i64; 2], limit: Option<usize>| {
            params_from_iter(
                [Value::from(start), Value::from(end)]
                    .into_iter()
                    .chain(tags.iter().cloned().map(Value::from))
                    .chain(days.values())
                    .chain(view.values())
                    .chain(limit.map(|limit| Value::from(limit as i64))),
            )
        };
        let source = source(tags, days, verified);
        let limit = 7 + tags.len() + days.values().count();
        let database = self.database.read();
        let mut found: Vec<(i64, Pin)> = Vec::new();
        for range in view.ranges() {
            let left = 1000 - found.len();
            if left == 0 {
                break;
            }
            found.extend(query_all::<_, Vec<_>>(
                &database,
                &format!(
                    "SELECT id, page, latitude, longitude, name, picture, date, position, end_date,
                            updated_at FROM (
                         SELECT places.rowid AS position, places.* FROM {source}{inside}
                         LIMIT ?{limit}
                     )"
                ),
                parameters(range, Some(left)),
                dated,
                "read places",
            ));
        }
        let mut travelers = Travelers {
            soonest: days.soonest_first(),
            ..Travelers::default()
        };
        let mut counted = Vec::new();
        for (_, place) in &found {
            if travelers.add(place, found.len() == 1000) {
                counted.push((place.clone(), found.len() == 1000));
            }
        }
        let (first, order) = order(days, updated);
        let mut tagged = tag_filter(tags, 0);
        if verified {
            tagged += " AND verified = 1";
        }
        let within_days = days.within(tags.len());
        let complete = tags.is_empty() && found.len() < 1000;
        found.extend(if complete {
            Vec::new()
        } else {
            query_all::<_, Vec<_>>(
                &database,
                &format!(
                    "SELECT id, page, latitude, longitude, name, picture, date, position, end_date,
                        updated_at FROM (
                     SELECT rowid AS position, * FROM places WHERE true{within_days}
                     ORDER BY {first}{order}, rowid{order} LIMIT 5000
                 ) WHERE cell >= ?1 AND cell < ?2{tagged}{inside}
                 ORDER BY {first}{order}, position{order} LIMIT 50"
                ),
                parameters([0, 1 << 40], None),
                dated,
                "read places",
            )
        });
        drop(database);
        let latest = newest(found, days, updated);
        for place in &latest {
            if travelers.add(place, true) {
                counted.push((place.clone(), true));
            }
        }
        Latest {
            latest,
            travelers: travelers.first(updated),
            countries: self.countries(&counted, days.soonest_first(), updated),
        }
    }

    pub fn visited(&self, tags: &[String], days: &Days, verified: bool) -> Vec<String> {
        let tags = &tag_keys(tags);
        let within = days.within(tags.len()) + if verified { " AND verified = 1" } else { "" };
        let filter = tag_filter(tags, 0);
        let countries = 3 + tags.len() + days.values().count();
        query_all(
            &self.database.read(),
            &format!(
                "SELECT value FROM json_each(?{countries}) WHERE EXISTS (
                     SELECT 1 FROM place_tags JOIN places ON id = place
                     WHERE tag = value AND place_tags.cell >= ?1 AND place_tags.cell < ?2
                         {filter}{within}
                 )"
            ),
            params_from_iter(
                [Value::from(0), Value::from(1i64 << 40)]
                    .into_iter()
                    .chain(tags.iter().cloned().map(Value::from))
                    .chain(days.values())
                    .chain([Value::from(COUNTRY_TAGS.clone())]),
            ),
            |row| row.get(0),
            "read visited countries",
        )
    }

    fn countries(&self, counted: &[(Pin, bool)], soonest: bool, updated: bool) -> Vec<Country> {
        let ids: Vec<&str> = counted.iter().map(|(place, _)| place.id.as_str()).collect();
        let found: Vec<(String, String)> = query_all(
            &self.database.read(),
            "SELECT place, tag FROM place_tags
             WHERE place IN (SELECT value FROM json_each(?1))
                 AND +tag IN (SELECT value FROM json_each(?2))",
            params![serde_json::to_string(&ids).unwrap(), *COUNTRY_TAGS],
            |row| Ok((row.get(0)?, row.get(1)?)),
            "read countries",
        );
        let mut tags: HashMap<&str, Vec<&str>> = HashMap::new();
        for (place, tag) in &found {
            tags.entry(place).or_default().push(tag);
        }
        let mut countries = Travelers {
            soonest,
            ..Travelers::default()
        };
        let mut streamers: HashMap<&str, HashSet<&str>> = HashMap::new();
        for (place, more) in counted {
            for tag in tags.get(place.id.as_str()).into_iter().flatten() {
                countries.count(tag, place, *more);
                streamers.entry(tag).or_default().insert(&place.page);
            }
        }
        countries
            .ordered(updated)
            .into_iter()
            .map(|country| Country {
                streamers: streamers[country.page.as_str()].len() as u32,
                tag: country.page,
                count: country.count,
                more: country.more,
                updated_at: country.updated_at,
                date: country.date,
                south: country.south,
                west: country.west,
                north: country.north,
                east: country.east,
            })
            .collect()
    }

    pub fn forget_tiles(&self) {
        self.tiles.lock().unwrap().clear();
    }

    pub fn tags(&self, prefix: &str) -> Vec<TagCount> {
        let prefix = tag_key(prefix);
        query_all(
            &self.database.read(),
            "SELECT tag, count FROM (
                 SELECT tag, count FROM tag_counts WHERE tag >= ?1 AND tag < ?2 LIMIT 5000
             ) ORDER BY count DESC, tag LIMIT 20",
            [&prefix, &format!("{prefix}\u{10FFFF}")],
            |row| {
                Ok(TagCount {
                    tag: row.get(0)?,
                    count: row.get(1)?,
                })
            },
            "read tags",
        )
    }

    pub fn list_json(&self, page: &str, all: bool) -> String {
        let places: Vec<String> = query_all(
            &self.database.read(),
            "SELECT id, latitude, longitude, name, date, text, links, picture, (
                 SELECT json_group_array(tag) FROM (
                     SELECT tag FROM place_tags WHERE place = places.id ORDER BY position
                 )
             ), end_date, spots, updated_at, public FROM places
             WHERE page = ?1 AND (public OR ?2) ORDER BY date IS NULL, date DESC, rowid DESC",
            params![page, all],
            |row| {
                let mut place = serde_json::to_string(&Listed {
                    id: row.get(0)?,
                    latitude: row.get(1)?,
                    longitude: row.get(2)?,
                    name: row.get(3)?,
                    date: row.get(4)?,
                    end_date: row.get(9)?,
                    text: row.get(5)?,
                    picture: row.get(7)?,
                    updated_at: row.get(11)?,
                    public: if all { Some(row.get(12)?) } else { None },
                })
                .unwrap();
                place.pop();
                Ok(format!(
                    "{place},\"links\":{},\"spots\":{},\"tags\":{}}}",
                    row.get_ref(6)?.as_str()?,
                    row.get_ref(10)?.as_str()?,
                    row.get_ref(8)?.as_str()?
                ))
            },
            "read places",
        );
        format!("{{\"places\":[{}]}}", places.join(","))
    }

    pub fn public(&self, page: &str, id: &str) -> Option<NewPlace> {
        query_one(
            &self.database.read(),
            "SELECT name, picture, spots FROM places WHERE id = ?1 AND page = ?2 AND public",
            [id, page],
            |row| {
                Ok(NewPlace {
                    name: row.get(0)?,
                    picture: row.get(1)?,
                    spots: serde_json::from_str(row.get_ref(2)?.as_str()?).unwrap_or_default(),
                    ..NewPlace::default()
                })
            },
            "read places",
        )
    }

    pub fn thumbnails(&self, page: &str, id: &str) -> HashMap<String, String> {
        let links: Option<String> = self
            .database
            .read()
            .query_row(
                "SELECT links FROM places WHERE page = ?1 AND id = ?2",
                [page, id],
                |row| row.get(0),
            )
            .optional()
            .unwrap_or_default();
        serde_json::from_str::<Vec<Link>>(&links.unwrap_or_default())
            .unwrap_or_default()
            .into_iter()
            .filter_map(|link| Some((link.url, link.thumbnail?)))
            .collect()
    }

    pub fn without_thumbnail(&self) -> Vec<(String, String)> {
        let places: Vec<(String, String)> = query_all(
            &self.database.read(),
            "SELECT id, links FROM places WHERE links LIKE '%kick.com%' ORDER BY rowid",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
            "read places with Kick links",
        );
        let mut seen = HashSet::new();
        places
            .into_iter()
            .flat_map(|(id, links)| {
                serde_json::from_str::<Vec<Link>>(&links)
                    .unwrap_or_default()
                    .into_iter()
                    .filter(|link| link.thumbnail.is_none() && kick_clip(&link.url).is_some())
                    .map(move |link| (id.clone(), link.url))
            })
            .filter(|link| seen.insert(link.clone()))
            .collect()
    }

    pub fn set_thumbnail(&self, id: &str, url: &str, thumbnail: &str) -> rusqlite::Result<()> {
        let mut database = self.database.lock();
        let transaction = database.transaction()?;
        let links: Option<String> = transaction
            .query_row("SELECT links FROM places WHERE id = ?1", [id], |row| {
                row.get(0)
            })
            .optional()?;
        let mut links: Vec<Link> =
            serde_json::from_str(&links.unwrap_or_default()).unwrap_or_default();
        for link in &mut links {
            if link.url == url && link.thumbnail.is_none() {
                link.thumbnail = Some(thumbnail.to_string());
            }
        }
        transaction.execute(
            "UPDATE places SET links = ?2 WHERE id = ?1",
            params![id, serde_json::to_string(&links).unwrap()],
        )?;
        transaction.commit()
    }

    pub fn unpictured(&self) -> Vec<(String, Vec<String>)> {
        let places: Vec<(String, String)> = query_all(
            &self.database.read(),
            "SELECT id, links FROM places WHERE id IN (SELECT place FROM unpictured_places)
             ORDER BY rowid",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
            "read the places to add pictures to",
        );
        places
            .into_iter()
            .map(|(id, links)| {
                let mut slugs: Vec<String> = serde_json::from_str::<Vec<Link>>(&links)
                    .unwrap_or_default()
                    .iter()
                    .filter_map(|link| twitch_slug(&link.url))
                    .collect();
                slugs.sort();
                slugs.dedup();
                (id, slugs)
            })
            .collect()
    }

    pub fn add_pictures(&self, id: &str, clips: &HashMap<String, String>) -> rusqlite::Result<()> {
        let mut database = self.database.lock();
        let transaction = database.transaction()?;
        let place: Option<(String, Option<String>, String)> = transaction
            .query_row(
                "SELECT links, picture, spots FROM places
                 WHERE id = ?1 AND id IN (SELECT place FROM unpictured_places)",
                [id],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .optional()?;
        let Some((links, picture, spots)) = place else {
            return Ok(());
        };
        let mut links: Vec<Link> = serde_json::from_str(&links).unwrap_or_default();
        let mut spots: Vec<Spot> = serde_json::from_str(&spots).unwrap_or_default();
        links.sort_by_key(|link| link.spot);
        let picture = picture.or_else(|| links.iter().find_map(|link| link_picture(link, clips)));
        for (index, spot) in spots.iter_mut().enumerate() {
            if spot.picture.is_none() {
                spot.picture = links
                    .iter()
                    .filter(|link| link.spot == Some(index))
                    .find_map(|link| link_picture(link, clips));
            }
        }
        transaction.execute(
            "UPDATE places SET picture = ?2, spots = ?3 WHERE id = ?1",
            params![id, picture, serde_json::to_string(&spots).unwrap()],
        )?;
        transaction.execute("DELETE FROM unpictured_places WHERE place = ?1", [id])?;
        transaction.commit()
    }

    pub fn any(&self, page: &str) -> bool {
        self.database
            .read()
            .query_row(
                "SELECT EXISTS (SELECT 1 FROM places WHERE page = ?1 AND public)",
                [page],
                |row| row.get(0),
            )
            .unwrap_or_else(|error| {
                warn!("failed to read places: {error:#}");
                false
            })
    }

    pub fn most(&self) -> u64 {
        self.database
            .read()
            .query_row(
                "SELECT coalesce(max(count), 0) FROM (SELECT count(*) AS count FROM places GROUP BY page)",
                [],
                |row| row.get(0),
            )
            .unwrap_or_else(|error| {
                warn!("failed to count places: {error:#}");
                0
            })
    }

    pub fn feed(&self, page: &str, now: u64, offset: usize) -> Feed {
        let current = self.current(page, now);
        let mut places: Vec<Summary> = query_all(
            &self.database.read(),
            "SELECT id, name, date, end_date, public, latitude, longitude, picture IS NOT NULL
             FROM places WHERE page = ?1
             ORDER BY date IS NULL, date DESC, rowid DESC LIMIT 26 OFFSET ?2",
            params![page, offset.min(2000)],
            summary,
            "read places",
        );
        let more = places.len() > 25;
        places.truncate(25);
        Feed {
            places,
            more,
            current,
        }
    }

    pub fn current(&self, page: &str, now: u64) -> Option<Summary> {
        let current: Vec<Summary> = query_all(
            &self.database.read(),
            &format!(
                "SELECT places.id, places.name, places.date, places.end_date, places.public,
                 places.latitude, places.longitude, places.picture IS NOT NULL
                 FROM places WHERE places.page = ?2 AND {CURRENT} LIMIT 1"
            ),
            params![now, page],
            summary,
            "read the current place",
        );
        current.into_iter().next()
    }

    pub fn unpictured_current(&self, page: &str, at: u64) -> Result<String, PlaceError> {
        let (id, pictured): (String, bool) = self
            .database
            .read()
            .query_row(
                &format!(
                    "SELECT places.id, places.picture IS NOT NULL
                     FROM places WHERE places.page = ?2 AND {CURRENT} LIMIT 1"
                ),
                params![at, page],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .optional()?
            .ok_or(PlaceError::NoCurrent)?;
        if pictured {
            return Err(PlaceError::Pictured);
        }
        Ok(id)
    }

    pub fn set_snapshot(
        &self,
        page: &str,
        id: &str,
        key: &str,
        picture: &str,
    ) -> Result<(), PlaceError> {
        let mut database = self.database.lock();
        let transaction = database.transaction()?;
        let pictured: bool = transaction
            .query_row(
                "SELECT picture IS NOT NULL FROM places WHERE page = ?1 AND id = ?2 AND public",
                [page, id],
                |row| row.get(0),
            )
            .optional()?
            .ok_or(PlaceError::NoCurrent)?;
        if pictured {
            return Err(PlaceError::Pictured);
        }
        transaction.execute(
            "INSERT OR REPLACE INTO place_snapshots (key, place) VALUES (?1, ?2)",
            [key, id],
        )?;
        transaction.execute(
            "UPDATE places SET picture = ?2, updated_at = ?3 WHERE id = ?1",
            params![id, picture, now()],
        )?;
        transaction.execute("DELETE FROM unpictured_places WHERE place = ?1", [id])?;
        Ok(transaction.commit()?)
    }

    pub fn take_unused_snapshots(&self) -> Vec<(String, String)> {
        let mut database = self.database.lock();
        let taken = database.transaction().and_then(|transaction| {
            let unused = transaction
                .prepare(
                    "DELETE FROM place_snapshots WHERE key IN (
                         SELECT key FROM place_snapshots WHERE NOT EXISTS (
                             SELECT 1 FROM places WHERE id = place
                             AND substr(picture, -length(key) - 1) = '/' || key
                         ) LIMIT 100
                     ) RETURNING key, place",
                )?
                .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?
                .collect::<rusqlite::Result<Vec<_>>>()?;
            transaction.commit()?;
            Ok(unused)
        });
        taken.unwrap_or_else(|error| {
            warn!("failed to take the unused snapshots: {error:#}");
            Vec::new()
        })
    }

    pub fn remember_snapshot(&self, key: &str, place: &str) {
        if let Err(error) = self.database.lock().execute(
            "INSERT OR REPLACE INTO place_snapshots (key, place) VALUES (?1, ?2)",
            [key, place],
        ) {
            warn!("failed to remember snapshot {key}: {error:#}");
        }
    }

    pub fn add(&self, page: &str, place: NewPlace) -> Result<Place, PlaceError> {
        let details = place.normalize()?;
        Ok(self.insert(page, vec![details], false)?.remove(0))
    }

    pub fn create(&self, page: &str, place: NewPlace, public: bool) -> Result<Place, PlaceError> {
        let details = place.normalize()?;
        if public && details.date.is_none() {
            return Err(PlaceError::Undated);
        }
        Ok(self.insert(page, vec![details], public)?.remove(0))
    }

    pub fn edit(
        &self,
        page: &str,
        id: &str,
        place: NewPlace,
        public: bool,
    ) -> Result<(), PlaceError> {
        let details = place.normalize()?;
        let mut database = self.database.lock();
        let transaction = database.transaction()?;
        let banned: bool = transaction
            .query_row(
                "SELECT coalesce((SELECT banned FROM accounts WHERE page_id = ?1), 0)
                 FROM places WHERE page = ?1 AND id = ?2",
                [page, id],
                |row| row.get(0),
            )
            .optional()?
            .ok_or(PlaceError::Unknown)?;
        if public && details.date.is_none() {
            return Err(PlaceError::Undated);
        }
        let cell = if public && !banned {
            cell(details.latitude, details.longitude)
        } else {
            -1
        };
        let (starts_at, ends_at) = span(&details);
        transaction.execute(
            "UPDATE places SET latitude = ?2, longitude = ?3, name = ?4, date = ?5,
                 end_date = ?6, public = ?7, cell = ?8, updated_at = ?9, starts_at = ?10,
                 ends_at = ?11 WHERE id = ?1",
            params![
                id,
                details.latitude,
                details.longitude,
                details.name,
                details.date,
                details.end_date,
                public,
                cell,
                now(),
                starts_at,
                ends_at
            ],
        )?;
        transaction.execute(
            "UPDATE place_tags SET cell = ?2 WHERE place = ?1",
            params![id, cell],
        )?;
        Ok(transaction.commit()?)
    }

    pub fn add_all(
        &self,
        page: &str,
        places: Vec<NewPlace>,
        public: bool,
    ) -> Result<Vec<Place>, PlaceError> {
        let places = places
            .into_iter()
            .enumerate()
            .map(|(index, place)| place.normalize().map_err(|_| PlaceError::InvalidAt(index)))
            .collect::<Result<Vec<NewPlace>, PlaceError>>()?;
        self.insert(page, places, public)
    }

    fn insert(
        &self,
        page: &str,
        places: Vec<NewPlace>,
        public: bool,
    ) -> Result<Vec<Place>, PlaceError> {
        let mut database = self.database.lock();
        let (count, limit, banned) = limits(&database, page)?;
        if count + places.len() > limit {
            return Err(PlaceError::Full(limit));
        }
        let transaction = database.transaction()?;
        let updated_at = now();
        let mut added = Vec::new();
        for details in places {
            let id = Uuid::new_v4().to_string();
            let public = public && details.date.is_some();
            add(
                &transaction,
                page,
                &id,
                &details,
                public && !banned,
                public,
                updated_at,
            )?;
            added.push(Place {
                id,
                public,
                details,
            });
        }
        transaction.commit()?;
        Ok(added)
    }

    pub fn update(&self, page: &str, id: &str, mut place: NewPlace) -> Result<Place, PlaceError> {
        let mut database = self.database.lock();
        let snapshot = place
            .picture
            .take_if(|picture| is_snapshot(&database, page, id, picture));
        let mut details = place.normalize()?;
        if snapshot.is_some() {
            details.picture = snapshot;
        }
        let transaction = database.transaction()?;
        let public = transaction
            .query_row(
                "SELECT public FROM places WHERE page = ?1 AND id = ?2",
                [page, id],
                |row| row.get(0),
            )
            .optional()?
            .ok_or(PlaceError::Unknown)?;
        if public && details.date.is_none() {
            return Err(PlaceError::Undated);
        }
        let cell = if public {
            cell(details.latitude, details.longitude)
        } else {
            -1
        };
        let (starts_at, ends_at) = span(&details);
        transaction.execute(
            "UPDATE places SET latitude = ?3, longitude = ?4, name = ?5, date = ?6, text = ?7,
                 links = ?8, cell = ?9, picture = ?10, end_date = ?11, spots = ?12, updated_at = ?13,
                 starts_at = ?14, ends_at = ?15
                 WHERE page = ?1 AND id = ?2",
            params![
                page,
                id,
                details.latitude,
                details.longitude,
                details.name,
                details.date,
                details.text,
                serde_json::to_string(&details.links).unwrap(),
                cell,
                details.picture,
                details.end_date,
                serde_json::to_string(&details.spots).unwrap(),
                now(),
                starts_at,
                ends_at
            ],
        )?;
        set_tags(&transaction, id, &details.tags, cell)?;
        hand_over(&transaction, id, &details.links)?;
        transaction.execute("DELETE FROM unpictured_places WHERE place = ?1", [id])?;
        transaction.commit()?;
        Ok(Place {
            id: id.to_string(),
            public,
            details,
        })
    }

    pub fn publish(
        &self,
        page: &str,
        ids: &[String],
        public: bool,
    ) -> Result<Published, PlaceError> {
        let mut database = self.database.lock();
        let transaction = database.transaction()?;
        let updated_at = now();
        let mut published = Published::default();
        for id in ids {
            let place: Option<(f64, f64, bool)> = transaction
                .query_row(
                    "SELECT latitude, longitude, date IS NOT NULL FROM places
                     WHERE page = ?1 AND id = ?2 AND public != ?3",
                    params![page, id, public],
                    |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
                )
                .optional()?;
            let Some((latitude, longitude, dated)) = place else {
                continue;
            };
            if public && !dated {
                published.undated += 1;
                continue;
            }
            let cell = if public {
                cell(latitude, longitude)
            } else {
                -1
            };
            transaction.execute(
                "UPDATE places SET public = ?2, cell = ?3,
                     updated_at = CASE WHEN ?2 THEN ?4 ELSE updated_at END WHERE id = ?1",
                params![id, public, cell, updated_at],
            )?;
            transaction.execute(
                "UPDATE place_tags SET cell = ?2 WHERE place = ?1",
                params![id, cell],
            )?;
            published.changed += 1;
        }
        transaction.commit()?;
        Ok(published)
    }

    pub fn remove(&self, page: &str, id: &str) -> Result<(), PlaceError> {
        let mut database = self.database.lock();
        let transaction = database.transaction()?;
        let removed =
            transaction.execute("DELETE FROM places WHERE page = ?1 AND id = ?2", [page, id])?;
        if removed == 0 {
            return Err(PlaceError::Unknown);
        }
        set_tags(&transaction, id, &[], 0)?;
        forget_clips(&transaction, id)?;
        Ok(transaction.commit()?)
    }

    pub fn remove_all(&self, page: &str, ids: &[String]) -> Result<usize, PlaceError> {
        let mut database = self.database.lock();
        let transaction = database.transaction()?;
        let mut removed = 0;
        for id in ids {
            if transaction.execute("DELETE FROM places WHERE page = ?1 AND id = ?2", [page, id])?
                > 0
            {
                set_tags(&transaction, id, &[], 0)?;
                forget_clips(&transaction, id)?;
                removed += 1;
            }
        }
        transaction.commit()?;
        Ok(removed)
    }
}

#[cfg(test)]
#[path = "tests/places.rs"]
mod tests;
