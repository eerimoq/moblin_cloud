use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex};

use rusqlite::{Connection, OptionalExtension, params};

use crate::clips::twitch_slug;
use crate::database::{Database, query_all};
use crate::deliveries::now;
use crate::live::day;
use crate::pictures::Window;
use crate::places::{LINK_DESCRIPTION, Link};

const DAY: u64 = 24 * 60 * 60;
const ENDED_INTERVAL: u64 = 12 * 60 * 60;

#[derive(Clone, Debug, PartialEq)]
pub struct Dated {
    pub place: String,
    pub date: String,
    pub end: String,
    pub public: bool,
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

pub fn ranked(mut clips: Vec<ChannelClip>) -> Vec<ChannelClip> {
    clips.sort_by_key(|clip| std::cmp::Reverse((clip.featured, clip.views)));
    clips
}

pub fn share(places: &[Dated], clips: Vec<ChannelClip>) -> HashMap<String, Vec<ChannelClip>> {
    let clips = ranked(clips);
    let windows: Vec<(&Dated, Window)> = places
        .iter()
        .filter_map(|place| Some((place, Window::of(&place.date, Some(&place.end))?)))
        .collect();
    let mut shared: HashMap<String, Vec<ChannelClip>> = HashMap::new();
    for clip in clips {
        let Some(day) = clip.created_at.get(..10) else {
            continue;
        };
        let mut chosen: Option<(bool, bool, &Dated)> = None;
        for (place, window) in &windows {
            if clip.created_at < window.start || clip.created_at >= window.end {
                continue;
            }
            let on_day = place.date.as_str() <= day && day <= place.end.as_str();
            if chosen.is_none_or(|(chosen_public, chosen_on_day, chosen)| {
                (place.public, on_day, &place.date) > (chosen_public, chosen_on_day, &chosen.date)
            }) {
                chosen = Some((place.public, on_day, place));
            }
        }
        if let Some((_, _, place)) = chosen {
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
                 coalesce(places.end_date, places.date), places.public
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
                        public: row.get(5)?,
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
        let links: Vec<Link> = serde_json::from_str(&links).unwrap_or_default();
        let mut remembered = remembered(&transaction, place)?;
        let ours = ours(&links, &remembered);
        hand_over_unmatched(&transaction, place, &mut remembered, &ours)?;
        let linked: HashSet<String> = links
            .iter()
            .filter_map(|link| twitch_slug(&link.url))
            .collect();
        let mut current: Vec<(&String, &usize)> = ours.iter().collect();
        current.sort_by_key(|(_, index)| **index);
        let slots = 10usize.saturating_sub(links.len() - ours.len());
        let wanted: Vec<&ChannelClip> = clips
            .iter()
            .filter(|clip| {
                ours.contains_key(&clip.slug)
                    || !(remembered.contains_key(&clip.slug) || linked.contains(&clip.slug))
            })
            .take(slots)
            .collect();
        let answered: HashSet<&str> = clips.iter().map(|clip| clip.slug.as_str()).collect();
        let mut kept: HashSet<&str> = wanted.iter().map(|clip| clip.slug.as_str()).collect();
        for (slug, _) in &current {
            if kept.len() < slots && !answered.contains(slug.as_str()) {
                kept.insert(slug);
            }
        }
        let dropped: Vec<(&String, &usize)> = current
            .into_iter()
            .filter(|(slug, _)| !kept.contains(slug.as_str()))
            .collect();
        let added: Vec<&&ChannelClip> = wanted
            .iter()
            .filter(|clip| !ours.contains_key(&clip.slug))
            .collect();
        let ours_picture = picture.as_ref().is_some_and(|picture| {
            remembered
                .values()
                .any(|clip| clip.thumbnail.as_ref() == Some(picture))
        });
        let mut changed = !dropped.is_empty() || !added.is_empty();
        if (ours_picture || (picture.is_none() && remembered.is_empty()))
            && let Some(thumbnail) = wanted.first().and_then(|clip| clip.thumbnail.clone())
            && picture.as_ref() != Some(&thumbnail)
        {
            picture = Some(thumbnail);
            changed = true;
        }
        let removed: HashSet<usize> = dropped.iter().map(|(_, index)| **index).collect();
        let mut links: Vec<Link> = links
            .into_iter()
            .enumerate()
            .filter(|(index, _)| !removed.contains(index))
            .map(|(_, link)| link)
            .collect();
        for (slug, _) in &dropped {
            transaction.execute(
                "DELETE FROM place_auto_clips WHERE place = ?1 AND slug = ?2",
                [place, slug.as_str()],
            )?;
        }
        for clip in added {
            let link = clip_link(&clip.slug, &clip.title);
            transaction.execute(
                "INSERT OR REPLACE INTO place_auto_clips (place, slug, thumbnail, description, removed)
                 VALUES (?1, ?2, ?3, ?4, 0)",
                params![place, clip.slug, clip.thumbnail, link.description],
            )?;
            links.push(link);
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

struct Remembered {
    thumbnail: Option<String>,
    link: Link,
    removed: bool,
}

fn clip_url(slug: &str) -> String {
    format!("https://clips.twitch.tv/{slug}")
}

fn clip_link(slug: &str, title: &str) -> Link {
    let description: String = title.trim().chars().take(LINK_DESCRIPTION).collect();
    let description = description.trim_end();
    Link {
        url: clip_url(slug),
        description: (!description.is_empty()).then(|| description.to_string()),
        ..Link::default()
    }
}

fn remembered(database: &Connection, place: &str) -> rusqlite::Result<HashMap<String, Remembered>> {
    database
        .prepare_cached(
            "SELECT slug, thumbnail, description, removed FROM place_auto_clips WHERE place = ?1",
        )?
        .query_map([place], |row| {
            let slug: String = row.get(0)?;
            Ok((
                slug.clone(),
                Remembered {
                    thumbnail: row.get(1)?,
                    link: Link {
                        url: clip_url(&slug),
                        description: row.get(2)?,
                        ..Link::default()
                    },
                    removed: row.get(3)?,
                },
            ))
        })?
        .collect()
}

fn ours(links: &[Link], remembered: &HashMap<String, Remembered>) -> HashMap<String, usize> {
    let mut ours = HashMap::new();
    for (index, link) in links.iter().enumerate() {
        if let Some(slug) = twitch_slug(&link.url)
            && remembered
                .get(&slug)
                .is_some_and(|clip| !clip.removed && clip.link == *link)
        {
            ours.entry(slug).or_insert(index);
        }
    }
    ours
}

fn hand_over_unmatched(
    database: &Connection,
    place: &str,
    remembered: &mut HashMap<String, Remembered>,
    ours: &HashMap<String, usize>,
) -> rusqlite::Result<()> {
    for (slug, clip) in remembered.iter_mut() {
        if !clip.removed && !ours.contains_key(slug) {
            database.execute(
                "UPDATE place_auto_clips SET removed = 1 WHERE place = ?1 AND slug = ?2",
                [place, slug.as_str()],
            )?;
            clip.removed = true;
        }
    }
    Ok(())
}

pub fn hand_over(database: &Connection, place: &str, links: &[Link]) -> rusqlite::Result<()> {
    let mut remembered = remembered(database, place)?;
    let ours = ours(links, &remembered);
    hand_over_unmatched(database, place, &mut remembered, &ours)
}

pub fn adopt(database: &Connection, place: &str, links: &str) -> rusqlite::Result<()> {
    let mut links: Vec<Link> = serde_json::from_str(links).unwrap_or_default();
    let slugs: Vec<String> = query_all(
        database,
        "SELECT slug FROM place_auto_clips WHERE place = ?1",
        [place],
        |row| row.get(0),
        "read the added clips",
    );
    let mut changed = false;
    for slug in slugs {
        let Some(index) = links
            .iter()
            .position(|link| link.url == clip_url(&slug) && link.spot.is_none())
        else {
            database.execute(
                "UPDATE place_auto_clips SET removed = 1 WHERE place = ?1 AND slug = ?2",
                [place, slug.as_str()],
            )?;
            continue;
        };
        let link = clip_link(
            &slug,
            links[index].description.as_deref().unwrap_or_default(),
        );
        changed |= link != links[index];
        database.execute(
            "UPDATE place_auto_clips SET description = ?3 WHERE place = ?1 AND slug = ?2",
            params![place, slug, link.description],
        )?;
        links[index] = link;
    }
    if changed {
        database.execute(
            "UPDATE places SET links = ?2 WHERE id = ?1",
            params![place, serde_json::to_string(&links).unwrap()],
        )?;
    }
    Ok(())
}

#[cfg(test)]
#[path = "tests/auto_clips.rs"]
mod tests;
