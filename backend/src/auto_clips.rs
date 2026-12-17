use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex};

use rusqlite::{OptionalExtension, params};

use crate::clips::twitch_slug;
use crate::database::{Database, query_all};
use crate::deliveries::now;
use crate::live::day;
use crate::pictures::Window;
use crate::places::Link;

const DAY: u64 = 24 * 60 * 60;
const ENDED_INTERVAL: u64 = 12 * 60 * 60;

#[derive(Clone, Debug, PartialEq)]
pub struct Dated {
    pub place: String,
    pub date: String,
    pub end: String,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Target {
    pub page: String,
    pub user_id: String,
    pub places: Vec<Dated>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct ChannelClip {
    pub slug: String,
    pub title: String,
    pub thumbnail: Option<String>,
    pub created_at: String,
    pub views: u64,
    pub featured: bool,
}

impl Target {
    pub fn window(&self) -> Option<Window> {
        let date = self.places.iter().map(|place| &place.date).min()?;
        let end = self.places.iter().map(|place| &place.end).max()?;
        Window::of(date, Some(end))
    }
}

pub fn share(places: &[Dated], mut clips: Vec<ChannelClip>) -> HashMap<String, Vec<ChannelClip>> {
    clips.sort_by_key(|clip| std::cmp::Reverse((clip.featured, clip.views)));
    let windows: Vec<(&Dated, Window)> = places
        .iter()
        .filter_map(|place| Some((place, Window::of(&place.date, Some(&place.end))?)))
        .collect();
    let mut shared: HashMap<String, Vec<ChannelClip>> = HashMap::new();
    for clip in clips {
        let Some(day) = clip.created_at.get(..10) else {
            continue;
        };
        let mut chosen: Option<(bool, &Dated)> = None;
        for (place, window) in &windows {
            if clip.created_at < window.start || clip.created_at >= window.end {
                continue;
            }
            let on_day = place.date.as_str() <= day && day <= place.end.as_str();
            if chosen.is_none_or(|(chosen_on_day, chosen)| {
                (on_day, &place.date) > (chosen_on_day, &chosen.date)
            }) {
                chosen = Some((on_day, place));
            }
        }
        if let Some((_, place)) = chosen {
            shared.entry(place.place.clone()).or_default().push(clip);
        }
    }
    shared
}

pub struct AutoClips {
    database: Arc<Database>,
    checked: Mutex<HashMap<String, u64>>,
}

impl AutoClips {
    pub fn new(database: Arc<Database>) -> Self {
        Self {
            database,
            checked: Mutex::default(),
        }
    }

    pub fn checked(&self, target: &Target, now: u64) {
        let mut checked = self.checked.lock().unwrap();
        for place in &target.places {
            checked.insert(place.place.clone(), now);
        }
    }

    pub fn targets(&self, now: u64) -> Vec<Target> {
        let rows: Vec<(String, String, Dated)> = query_all(
            &self.database.read(),
            "SELECT accounts.page_id, identities.user_id, places.id, places.date,
                 coalesce(places.end_date, places.date)
             FROM accounts
             CROSS JOIN identities INDEXED BY identities_account ON identities.account = accounts.id
             CROSS JOIN places ON places.page = accounts.page_id
             WHERE accounts.auto_clips AND accounts.premium AND NOT accounts.banned
                 AND identities.platform = 'twitch'
                 AND places.date <= ?1
                 AND coalesce(places.end_date, places.date) >= ?2
             ORDER BY places.date DESC, places.rowid DESC",
            params![day(now + DAY), day(now.saturating_sub(8 * DAY))],
            |row| {
                Ok((
                    row.get(0)?,
                    row.get(1)?,
                    Dated {
                        place: row.get(2)?,
                        date: row.get(3)?,
                        end: row.get(4)?,
                    },
                ))
            },
            "read the places to add clips to",
        );
        let ongoing = day(now.saturating_sub(DAY));
        let mut checked = self.checked.lock().unwrap();
        checked.retain(|_, at| now.saturating_sub(*at) < ENDED_INTERVAL);
        let mut targets: Vec<Target> = Vec::new();
        let mut indexes: HashMap<String, usize> = HashMap::new();
        for (page, user_id, place) in rows {
            if place.end < ongoing && checked.contains_key(&place.place) {
                continue;
            }
            match indexes.get(&page) {
                Some(&index) => targets[index].places.push(place),
                None if targets.len() < 500 => {
                    indexes.insert(page.clone(), targets.len());
                    targets.push(Target {
                        page,
                        user_id,
                        places: vec![place],
                    });
                }
                None => {}
            }
        }
        targets
    }

    pub fn add(&self, page: &str, place: &str, clips: &[ChannelClip]) -> rusqlite::Result<bool> {
        let mut database = self.database.lock();
        let transaction = database.transaction()?;
        let found: Option<(String, Option<String>)> = transaction
            .query_row(
                "SELECT links, picture FROM places WHERE page = ?1 AND id = ?2
                 AND EXISTS (SELECT 1 FROM accounts WHERE page_id = ?1
                     AND auto_clips AND premium AND NOT banned)",
                [page, place],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .optional()?;
        let Some((links, mut picture)) = found else {
            return Ok(false);
        };
        let mut links: Vec<Link> = serde_json::from_str(&links).unwrap_or_default();
        let remembered: HashMap<String, Option<String>> = transaction
            .prepare("SELECT slug, thumbnail FROM place_auto_clips WHERE place = ?1")?
            .query_map([place], |row| Ok((row.get(0)?, row.get(1)?)))?
            .collect::<rusqlite::Result<_>>()?;
        let linked: HashSet<String> = links
            .iter()
            .filter_map(|link| twitch_slug(&link.url))
            .collect();
        let current: Vec<String> = links
            .iter()
            .filter_map(|link| twitch_slug(&link.url))
            .filter(|slug| remembered.contains_key(slug))
            .collect();
        let slots = 10usize.saturating_sub(links.len() - current.len());
        let wanted: Vec<&ChannelClip> = clips
            .iter()
            .filter(|clip| remembered.contains_key(&clip.slug) == linked.contains(&clip.slug))
            .take(slots)
            .collect();
        let answered: HashSet<&str> = clips.iter().map(|clip| clip.slug.as_str()).collect();
        let mut kept: HashSet<&str> = wanted.iter().map(|clip| clip.slug.as_str()).collect();
        for slug in &current {
            if kept.len() < slots && !answered.contains(slug.as_str()) {
                kept.insert(slug);
            }
        }
        let dropped: HashSet<&String> = current
            .iter()
            .filter(|slug| !kept.contains(slug.as_str()))
            .collect();
        let added: Vec<&&ChannelClip> = wanted
            .iter()
            .filter(|clip| !linked.contains(&clip.slug))
            .collect();
        let ours = picture.as_ref().is_some_and(|picture| {
            remembered
                .values()
                .any(|thumbnail| thumbnail.as_ref() == Some(picture))
        });
        let mut changed = !dropped.is_empty() || !added.is_empty();
        if (ours || (picture.is_none() && remembered.is_empty()))
            && let Some(thumbnail) = wanted.first().and_then(|clip| clip.thumbnail.clone())
            && picture.as_ref() != Some(&thumbnail)
        {
            picture = Some(thumbnail);
            changed = true;
        }
        links.retain(|link| twitch_slug(&link.url).is_none_or(|slug| !dropped.contains(&slug)));
        for slug in &dropped {
            transaction.execute(
                "DELETE FROM place_auto_clips WHERE place = ?1 AND slug = ?2",
                [place, slug.as_str()],
            )?;
        }
        for clip in added {
            links.push(Link {
                url: format!("https://clips.twitch.tv/{}", clip.slug),
                description: Some(clip.title.clone()),
                spot: None,
            });
            transaction.execute(
                "INSERT OR REPLACE INTO place_auto_clips (place, slug, thumbnail) VALUES (?1, ?2, ?3)",
                params![place, clip.slug, clip.thumbnail],
            )?;
        }
        if changed {
            transaction.execute(
                "UPDATE places SET links = ?2, picture = ?3, updated_at = ?4 WHERE id = ?1",
                params![
                    place,
                    serde_json::to_string(&links).unwrap(),
                    picture,
                    now()
                ],
            )?;
        }
        transaction.commit()?;
        Ok(changed)
    }
}

#[cfg(test)]
#[path = "tests/auto_clips.rs"]
mod tests;
