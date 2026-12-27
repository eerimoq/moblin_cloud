use reqwest::Url;
use serde::Serialize;

use crate::places::{is_date, is_image};

#[derive(Debug, PartialEq, Serialize)]
pub struct PlaceClip {
    pub slug: String,
    pub title: String,
    pub thumbnail: Option<String>,
}

#[derive(Debug, PartialEq)]
pub struct Window {
    pub start: String,
    pub end: String,
}

fn days_in(year: u32, month: u32) -> u32 {
    match month {
        4 | 6 | 9 | 11 => 30,
        2 if year.is_multiple_of(4) && (!year.is_multiple_of(100) || year.is_multiple_of(400)) => {
            29
        }
        2 => 28,
        _ => 31,
    }
}

fn day_of(date: &str) -> Option<(u32, u32, u32)> {
    if !is_date(date) {
        return None;
    }
    Some((
        date[..4].parse().ok()?,
        date[5..7].parse().ok()?,
        date[8..].parse().ok()?,
    ))
}

impl Window {
    pub fn of(date: &str, end: Option<&str>) -> Option<Self> {
        let end = end.unwrap_or(date);
        if end < date {
            return None;
        }
        let (year, month, day) = day_of(date)?;
        let before = match (month, day) {
            (1, 1) => (year - 1, 12, 31),
            (_, 1) => (year, month - 1, days_in(year, month - 1)),
            _ => (year, month, day - 1),
        };
        let (year, month, day) = day_of(end)?;
        let after = match (month, day) {
            (12, 31) => (year + 1, 1, 1),
            _ if day == days_in(year, month) => (year, month + 1, 1),
            _ => (year, month, day + 1),
        };
        let time = |(year, month, day): (u32, u32, u32), hour: u32| {
            format!("{year:04}-{month:02}-{day:02}T{hour:02}:00:00Z")
        };
        Some(Self {
            start: time(before, 10),
            end: time(after, 12),
        })
    }
}

pub fn thumbnail(url: &str) -> Option<String> {
    (url.chars().count() <= 500 && Url::parse(url).is_ok_and(|url| is_image(&url)))
        .then(|| url.to_string())
}

#[cfg(test)]
#[path = "tests/pictures.rs"]
mod tests;
