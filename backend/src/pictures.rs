use std::collections::HashSet;

use reqwest::Url;
use serde::Serialize;

use crate::places::{is_date, is_image};

#[derive(Debug, PartialEq, Serialize)]
pub struct Picture {
    pub url: String,
    pub title: String,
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

impl Window {
    pub fn of(date: &str) -> Option<Self> {
        if !is_date(date) {
            return None;
        }
        let year: u32 = date[..4].parse().ok()?;
        let month: u32 = date[5..7].parse().ok()?;
        let day: u32 = date[8..].parse().ok()?;
        let before = match (month, day) {
            (1, 1) => (year - 1, 12, 31),
            (_, 1) => (year, month - 1, days_in(year, month - 1)),
            _ => (year, month, day - 1),
        };
        let after = match (month, day) {
            (12, 31) => (year + 1, 1, 1),
            _ if day == days_in(year, month) => (year, month + 1, 1),
            _ => (year, month, day + 1),
        };
        let noon = |(year, month, day): (u32, u32, u32)| {
            format!("{year:04}-{month:02}-{day:02}T12:00:00Z")
        };
        Some(Self {
            start: noon(before),
            end: noon(after),
        })
    }
}

pub fn thumbnail(url: &str) -> Option<String> {
    (url.chars().count() <= 500 && Url::parse(url).is_ok_and(|url| is_image(&url)))
        .then(|| url.to_string())
}

pub fn few(pictures: impl IntoIterator<Item = Picture>) -> Vec<Picture> {
    let mut seen = HashSet::new();
    pictures
        .into_iter()
        .filter(|picture| seen.insert(picture.url.clone()))
        .take(8)
        .collect()
}

#[cfg(test)]
#[path = "tests/pictures.rs"]
mod tests;
