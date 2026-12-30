use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex};

use log::warn;
use rusqlite::Params;
use serde::Serialize;

use crate::accounts::Platform;
use crate::auth::{Auth, TwitchStream};
use crate::database::{Database, query_all};
use crate::pictures;
use crate::places::CURRENT;

const DAY: u64 = 24 * 60 * 60;

#[derive(Clone, Debug, PartialEq)]
pub struct Candidate {
    pub page: String,
    pub place: String,
    pub name: String,
    pub picture: Option<String>,
    pub latitude: f64,
    pub longitude: f64,
    pub user_id: String,
    pub platform: Platform,
    pub login: String,
    pub tags: Vec<String>,
    pub date: String,
    pub end_date: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct LiveStream {
    pub page: String,
    pub place: String,
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub picture: Option<String>,
    pub latitude: f64,
    pub longitude: f64,
    pub platform: Platform,
    pub login: String,
    pub title: String,
    pub viewers: u64,
    #[serde(rename = "startedAt")]
    pub started_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub thumbnail: Option<String>,
    pub tags: Vec<String>,
    pub date: String,
    #[serde(rename = "endDate", skip_serializing_if = "Option::is_none")]
    pub end_date: Option<String>,
}

pub fn day(seconds: u64) -> String {
    let days = (seconds / DAY) as i64 + 719_468;
    let era = days.div_euclid(146_097);
    let of_era = days.rem_euclid(146_097);
    let year_of_era = (of_era - of_era / 1460 + of_era / 36_524 - of_era / 146_096) / 365;
    let of_year = of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    let shifted_month = (5 * of_year + 2) / 153;
    let day = of_year - (153 * shifted_month + 2) / 5 + 1;
    let month = if shifted_month < 10 {
        shifted_month + 3
    } else {
        shifted_month - 9
    };
    let year = year_of_era + era * 400 + i64::from(month <= 2);
    format!("{year:04}-{month:02}-{day:02}")
}

pub fn time(seconds: u64) -> String {
    let of_day = seconds % DAY;
    format!(
        "{}T{:02}:{:02}:{:02}Z",
        day(seconds),
        of_day / 3600,
        of_day / 60 % 60,
        of_day % 60
    )
}

impl Candidate {
    fn stream(&self, login: &str, title: &str, viewers: u64, started_at: String) -> LiveStream {
        LiveStream {
            page: self.page.clone(),
            place: self.place.clone(),
            name: self.name.clone(),
            picture: self.picture.clone(),
            latitude: self.latitude,
            longitude: self.longitude,
            platform: self.platform,
            login: login.to_string(),
            title: title.to_string(),
            viewers,
            started_at,
            thumbnail: None,
            tags: self.tags.clone(),
            date: self.date.clone(),
            end_date: self.end_date.clone(),
        }
    }
}

pub fn streaming(
    candidates: &[Candidate],
    streams: &HashMap<String, TwitchStream>,
    reported: &[(Candidate, u64)],
) -> Vec<LiveStream> {
    let mut live: Vec<LiveStream> = candidates
        .iter()
        .filter_map(|candidate| {
            let stream = streams.get(&candidate.user_id)?;
            Some(LiveStream {
                thumbnail: pictures::thumbnail(
                    &stream
                        .thumbnail
                        .replace("{width}", "440")
                        .replace("{height}", "248"),
                ),
                ..candidate.stream(
                    &stream.login,
                    &stream.title,
                    stream.viewers,
                    stream.started_at.clone(),
                )
            })
        })
        .collect();
    let pages: HashSet<String> = live.iter().map(|stream| stream.page.clone()).collect();
    live.extend(
        reported
            .iter()
            .filter(|(candidate, _)| !pages.contains(&candidate.page))
            .map(|(candidate, since)| candidate.stream(&candidate.login, "", 0, time(*since))),
    );
    live.sort_by(|first, second| {
        second
            .viewers
            .cmp(&first.viewers)
            .then_with(|| first.page.cmp(&second.page))
    });
    live
}

pub struct Live {
    database: Arc<Database>,
    streams: Mutex<Arc<Vec<LiveStream>>>,
    found: Mutex<HashMap<String, TwitchStream>>,
}

impl Live {
    pub fn new(database: Arc<Database>) -> Self {
        Self {
            database,
            streams: Mutex::default(),
            found: Mutex::default(),
        }
    }

    pub fn streams(&self) -> Arc<Vec<LiveStream>> {
        self.streams.lock().unwrap().clone()
    }

    fn read(&self, of: &str, params: impl Params) -> Vec<Candidate> {
        let rows: Vec<Candidate> = query_all(
            &self.database.read(),
            &format!(
                "SELECT places.page, places.id, places.name, places.latitude, places.longitude,
                 identities.user_id, places.picture, places.date, places.end_date,
                 (SELECT json_group_array(tag)
                     FROM (SELECT tag FROM place_tags WHERE place = places.id ORDER BY position)),
                 identities.platform, identities.login
             FROM accounts
             CROSS JOIN identities INDEXED BY identities_account ON identities.account = accounts.id
             CROSS JOIN places ON places.page = accounts.page_id
             WHERE {of} AND identities.platform IN ('twitch', 'kick') AND NOT accounts.banned
                 AND {CURRENT}, identities.platform DESC"
            ),
            params,
            |row| {
                Ok(Candidate {
                    page: row.get(0)?,
                    place: row.get(1)?,
                    name: row.get(2)?,
                    latitude: row.get(3)?,
                    longitude: row.get(4)?,
                    user_id: row.get(5)?,
                    picture: row.get(6)?,
                    date: row.get(7)?,
                    end_date: row.get(8)?,
                    tags: serde_json::from_str(&row.get::<_, String>(9)?).unwrap_or_default(),
                    platform: Platform::parse(&row.get::<_, String>(10)?)
                        .unwrap_or(Platform::Twitch),
                    login: row.get(11)?,
                })
            },
            "read the places to check for live streams",
        );
        let mut seen = HashSet::new();
        rows.into_iter()
            .filter(|candidate| seen.insert(candidate.page.clone()))
            .take(500)
            .collect()
    }

    pub fn candidates(&self, now: u64) -> Vec<Candidate> {
        self.read("accounts.premium AND identities.platform = 'twitch'", [now])
    }

    pub fn reported(&self, now: u64, since: &HashMap<String, u64>) -> Vec<(Candidate, u64)> {
        if since.is_empty() {
            return Vec::new();
        }
        let pages = serde_json::to_string(&since.keys().collect::<Vec<_>>()).unwrap_or_default();
        self.read(
            "accounts.page_id IN (SELECT value FROM json_each(?2))",
            rusqlite::params![now, pages],
        )
        .into_iter()
        .filter_map(|candidate| {
            let since = *since.get(&candidate.page)?;
            Some((candidate, since))
        })
        .collect()
    }

    pub async fn check(&self, auth: &Auth, now: u64, reported: &HashMap<String, u64>) {
        let candidates = if auth.has(Platform::Twitch) {
            self.candidates(now)
        } else {
            Vec::new()
        };
        let ids: Vec<&str> = candidates
            .iter()
            .map(|candidate| candidate.user_id.as_str())
            .collect();
        let mut found = std::mem::take(&mut *self.found.lock().unwrap());
        found.retain(|user_id, _| ids.contains(&user_id.as_str()));
        for batch in ids.chunks(100) {
            match auth.twitch_streams(batch).await {
                Ok(streams) => {
                    for user_id in batch {
                        found.remove(*user_id);
                    }
                    for stream in streams {
                        if batch.contains(&stream.user_id.as_str()) {
                            found.insert(stream.user_id.clone(), stream);
                        }
                    }
                }
                Err(error) => warn!("{error:#}"),
            }
        }
        let reported = self.reported(now, reported);
        *self.streams.lock().unwrap() = Arc::new(streaming(&candidates, &found, &reported));
        *self.found.lock().unwrap() = found;
    }
}

#[cfg(test)]
#[path = "tests/live.rs"]
mod tests;
