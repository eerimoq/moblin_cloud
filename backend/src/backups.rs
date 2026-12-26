use std::collections::HashMap;
use std::io::{Read, Write};
use std::sync::Arc;

use flate2::Compression;
use flate2::read::GzDecoder;
use flate2::write::GzEncoder;
use log::warn;
use ring::digest::{SHA256, digest};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

use crate::database::{Database, query_all};
use crate::deliveries::now;
use crate::pages::{self, Feature, Settings, is_color};
use crate::places::{self, SavedPlace};

const VERSION: u64 = 1;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Backup {
    #[serde(rename = "moblinCloud")]
    pub version: u64,
    #[serde(rename = "savedAt", default)]
    pub saved_at: u64,
    #[serde(default)]
    pub places: Vec<SavedPlace>,
    #[serde(default)]
    pub settings: Settings,
}

impl Backup {
    fn same(&self, other: &Self) -> bool {
        self.places == other.places && self.settings == other.settings
    }

    fn empty(&self) -> bool {
        self.places.is_empty() && self.settings == Settings::default()
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Cause {
    Streamer,
    Assistant,
    App,
    Moblin,
}

impl Cause {
    fn name(self) -> String {
        serde_json::to_value(self)
            .unwrap()
            .as_str()
            .unwrap()
            .to_string()
    }
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Summary {
    pub id: String,
    pub at: u64,
    pub cause: Cause,
    pub places: usize,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Allowed {
    pub premium: bool,
    pub payable: bool,
}

#[derive(Debug, Default, PartialEq, Serialize)]
pub struct Names {
    pub count: usize,
    pub names: Vec<String>,
}

impl Names {
    fn add(&mut self, name: &str) {
        self.count += 1;
        if self.names.len() < 20 {
            self.names.push(name.to_string());
        }
    }
}

#[derive(Debug, PartialEq, Serialize)]
pub struct Changed {
    pub name: String,
    pub fields: Vec<&'static str>,
}

#[derive(Debug, Default, PartialEq, Serialize)]
pub struct Changes {
    pub added: Names,
    pub removed: Names,
    #[serde(rename = "changedCount")]
    pub changed_count: usize,
    pub changed: Vec<Changed>,
    pub settings: Vec<String>,
}

#[derive(Debug, PartialEq)]
pub enum BackupError {
    Unknown,
    Newer,
    Currency,
    NotSaved,
}

fn not_saved(error: rusqlite::Error) -> BackupError {
    warn!("failed to save a backup: {error:#}");
    BackupError::NotSaved
}

const FIELDS: [(&str, &str); 11] = [
    ("name", "name"),
    ("latitude", "position"),
    ("longitude", "position"),
    ("date", "date"),
    ("endDate", "date"),
    ("text", "text"),
    ("picture", "picture"),
    ("links", "links"),
    ("spots", "spots"),
    ("tags", "tags"),
    ("public", "public"),
];

fn changed_fields(from: &SavedPlace, to: &SavedPlace) -> Vec<&'static str> {
    let from = serde_json::to_value(from).unwrap();
    let to = serde_json::to_value(to).unwrap();
    let mut fields = Vec::new();
    for (key, field) in FIELDS {
        if from.get(key) != to.get(key) && !fields.contains(&field) {
            fields.push(field);
        }
    }
    fields
}

fn changes(current: &Backup, target: &Backup) -> Changes {
    let mut changes = Changes::default();
    let now: HashMap<&str, &SavedPlace> = current
        .places
        .iter()
        .map(|place| (place.id.as_str(), place))
        .collect();
    let then: HashMap<&str, &SavedPlace> = target
        .places
        .iter()
        .map(|place| (place.id.as_str(), place))
        .collect();
    for place in &target.places {
        match now.get(place.id.as_str()) {
            None => changes.added.add(&place.details.name),
            Some(current) => {
                let fields = changed_fields(current, place);
                if fields.is_empty() {
                    continue;
                }
                changes.changed_count += 1;
                if changes.changed.len() < 20 {
                    changes.changed.push(Changed {
                        name: current.details.name.clone(),
                        fields,
                    });
                }
            }
        }
    }
    for place in &current.places {
        if !then.contains_key(place.id.as_str()) {
            changes.removed.add(&place.details.name);
        }
    }
    let from = serde_json::to_value(&current.settings).unwrap();
    let to = serde_json::to_value(&target.settings).unwrap();
    let keys = |value: &Value| -> Vec<String> {
        value
            .as_object()
            .map(|value| value.keys().cloned().collect())
            .unwrap_or_default()
    };
    let mut names = keys(&to);
    names.extend(keys(&from));
    names.sort();
    names.dedup();
    changes.settings = names
        .into_iter()
        .filter(|key| from.get(key) != to.get(key))
        .collect();
    changes
}

fn unpaid<T: Clone>(new: Option<Feature<T>>, current: &Option<Feature<T>>) -> Option<Feature<T>> {
    let on = current.as_ref().is_some_and(|feature| feature.enabled);
    new.map(|feature| Feature {
        enabled: feature.enabled && on,
        ..feature
    })
}

fn allowed(new: Settings, current: &Settings, allowed: Allowed) -> Settings {
    let mut new = new;
    if !allowed.premium {
        if new.accent.as_deref().is_some_and(is_color) {
            new.accent = current.accent.clone();
        }
        if new.font.is_some() {
            new.font = current.font.clone();
        }
    }
    if !allowed.payable {
        new.tips = unpaid(new.tips, &current.tips);
        new.spin = unpaid(new.spin, &current.spin);
        new.effects = unpaid(new.effects, &current.effects);
        new.media = unpaid(new.media, &current.media);
    }
    new
}

fn current(database: &Connection, page: &str) -> Result<Backup, BackupError> {
    Ok(Backup {
        version: VERSION,
        saved_at: now(),
        places: places::saved(database, page).map_err(not_saved)?,
        settings: pages::saved(database, page).map_err(not_saved)?,
    })
}

fn packed(backup: &Backup) -> Vec<u8> {
    let mut encoder = GzEncoder::new(Vec::new(), Compression::default());
    encoder
        .write_all(&serde_json::to_vec(backup).unwrap())
        .unwrap();
    encoder.finish().unwrap()
}

fn unpacked(data: &[u8]) -> Option<Backup> {
    let mut text = String::new();
    GzDecoder::new(data).read_to_string(&mut text).ok()?;
    serde_json::from_str(&text).ok()
}

pub fn kept(premium: bool) -> usize {
    if premium { 10 } else { 3 }
}

fn hash(backup: &Backup) -> Vec<u8> {
    let content = serde_json::to_vec(&(&backup.places, &backup.settings)).unwrap();
    digest(&SHA256, &content).as_ref().to_vec()
}

fn due(database: &Connection, page: &str) -> Result<bool, BackupError> {
    let newest: Option<u64> = database
        .query_row(
            "SELECT max(at) FROM backups WHERE page = ?1",
            [page],
            |row| row.get(0),
        )
        .map_err(not_saved)?;
    Ok(newest.is_none_or(|at| now().saturating_sub(at) >= 24 * 60 * 60))
}

fn take(database: &Connection, page: &str, cause: Cause) -> Result<Option<Summary>, BackupError> {
    let backup = current(database, page)?;
    let hash = hash(&backup);
    let known: bool = database
        .query_row(
            "SELECT EXISTS (SELECT 1 FROM backups WHERE page = ?1 AND hash = ?2)",
            params![page, hash],
            |row| row.get(0),
        )
        .map_err(not_saved)?;
    if known || backup.empty() {
        return Ok(None);
    }
    let summary = Summary {
        id: Uuid::new_v4().to_string(),
        at: backup.saved_at,
        cause,
        places: backup.places.len(),
    };
    database
        .execute(
            "INSERT INTO backups (id, page, at, cause, places, hash, data)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                summary.id,
                page,
                summary.at,
                cause.name(),
                summary.places,
                hash,
                packed(&backup)
            ],
        )
        .map_err(not_saved)?;
    database
        .execute(
            "DELETE FROM backups WHERE page = ?1 AND rowid NOT IN (
                 SELECT rowid FROM backups WHERE page = ?1 ORDER BY at DESC, rowid DESC LIMIT ?2
             )",
            params![
                page,
                database
                    .query_row(
                        "SELECT coalesce((SELECT premium FROM accounts WHERE page_id = ?1), 0)",
                        [page],
                        |row| row.get(0),
                    )
                    .map(kept)
                    .map_err(not_saved)?
            ],
        )
        .map_err(not_saved)?;
    Ok(Some(summary))
}

fn checked(
    database: &Connection,
    page: &str,
    id: &str,
    may: Allowed,
) -> Result<(Backup, Backup), BackupError> {
    let data: Vec<u8> = database
        .query_row(
            "SELECT data FROM backups WHERE page = ?1 AND id = ?2",
            [page, id],
            |row| row.get(0),
        )
        .optional()
        .map_err(not_saved)?
        .ok_or(BackupError::Unknown)?;
    let backup = unpacked(&data).ok_or_else(|| {
        warn!("failed to read backup {id}");
        BackupError::NotSaved
    })?;
    if backup.version > VERSION {
        return Err(BackupError::Newer);
    }
    let now = current(database, page)?;
    let settings = allowed(backup.settings, &now.settings, may);
    let paid = &now.settings;
    if settings.currency() != paid.currency()
        && (paid.tips().is_some()
            || paid.spin().is_some()
            || paid.effects().is_some()
            || paid.media().is_some())
    {
        return Err(BackupError::Currency);
    }
    let target = Backup { settings, ..backup };
    Ok((now, target))
}

pub struct Backups {
    database: Arc<Database>,
}

impl Backups {
    pub fn new(database: Arc<Database>) -> Self {
        Self { database }
    }

    pub fn before(&self, page: &str, cause: Cause) {
        let mut database = self.database.lock();
        let taken = database
            .transaction()
            .map_err(not_saved)
            .and_then(|transaction| {
                if due(&transaction, page)? {
                    take(&transaction, page, cause)?;
                }
                transaction.commit().map_err(not_saved)
            });
        if taken.is_err() {
            warn!("no backup of page {page} before a change");
        }
    }

    pub fn list(&self, page: &str) -> Vec<Summary> {
        query_all(
            &self.database.read(),
            "SELECT id, at, cause, places FROM backups WHERE page = ?1 ORDER BY at DESC, rowid DESC",
            [page],
            |row| {
                let cause: String = row.get(2)?;
                Ok(Summary {
                    id: row.get(0)?,
                    at: row.get(1)?,
                    cause: serde_json::from_value(Value::String(cause)).unwrap_or(Cause::Streamer),
                    places: row.get(3)?,
                })
            },
            "read backups",
        )
    }

    pub fn changes(&self, page: &str, id: &str, may: Allowed) -> Result<Changes, BackupError> {
        let (now, target) = checked(&self.database.read(), page, id, may)?;
        Ok(changes(&now, &target))
    }

    pub fn restore(&self, page: &str, id: &str, may: Allowed) -> Result<(), BackupError> {
        let mut database = self.database.lock();
        let transaction = database.transaction().map_err(not_saved)?;
        let (now, target) = checked(&transaction, page, id, may)?;
        if now.same(&target) {
            return Ok(());
        }
        places::replace(&transaction, page, &target.places).map_err(not_saved)?;
        pages::store(&transaction, page, &target.settings).map_err(|_| BackupError::NotSaved)?;
        transaction.commit().map_err(not_saved)
    }

    pub fn prune(&self) {
        if let Err(error) = self.database.lock().execute(
            "DELETE FROM backups WHERE at < ?1",
            [now().saturating_sub(30 * 24 * 60 * 60)],
        ) {
            warn!("failed to prune backups: {error:#}");
        }
    }
}

#[cfg(test)]
#[path = "tests/backups.rs"]
mod tests;
