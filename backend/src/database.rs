use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard};

use std::fmt::Display;

use anyhow::{Context, Result};
use log::warn;
use rusqlite::{Connection, OptionalExtension, Params, Row, params};

use crate::accounts::{reserved_handle, valid_handle};
use crate::places::mercator;

pub struct Database {
    connection: Mutex<Connection>,
    path: Option<PathBuf>,
}

fn migrate(connection: &Connection) -> rusqlite::Result<()> {
    let premium = connection
        .query_row(
            "SELECT 1 FROM pragma_table_info('accounts') WHERE name = 'premium'",
            [],
            |_| Ok(()),
        )
        .optional()?;
    if premium.is_none() {
        connection.execute(
            "ALTER TABLE accounts ADD COLUMN premium INTEGER NOT NULL DEFAULT 0",
            [],
        )?;
    }
    let handle = connection
        .query_row(
            "SELECT 1 FROM pragma_table_info('accounts') WHERE name = 'handle'",
            [],
            |_| Ok(()),
        )
        .optional()?;
    if handle.is_none() {
        connection.execute("ALTER TABLE accounts ADD COLUMN handle TEXT", [])?;
    }
    connection.execute(
        "CREATE UNIQUE INDEX IF NOT EXISTS accounts_handle ON accounts (handle)",
        [],
    )?;
    let named = connection
        .query_row(
            "SELECT 1 FROM server_settings WHERE name = 'handles_given'",
            [],
            |_| Ok(()),
        )
        .optional()?;
    if named.is_none() {
        let logins: Vec<(String, String)> = connection
            .prepare(
                "SELECT account, login FROM identities
                 JOIN accounts ON accounts.id = identities.account
                 WHERE handle IS NULL
                 ORDER BY platform = 'twitch' DESC, platform, accounts.rowid",
            )?
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?
            .collect::<rusqlite::Result<_>>()?;
        for (account, login) in logins {
            let handle = login.trim().to_lowercase();
            if valid_handle(&handle) && !reserved_handle(&handle) {
                connection.execute(
                    "UPDATE accounts SET handle = ?2 WHERE id = ?1 AND handle IS NULL
                     AND NOT EXISTS (SELECT 1 FROM accounts WHERE handle = ?2)",
                    params![account, handle],
                )?;
            }
        }
        connection.execute(
            "INSERT INTO server_settings (name, value) VALUES ('handles_given', '1')",
            [],
        )?;
    }
    let held = connection
        .query_row(
            "SELECT 1 FROM pragma_table_info('deliveries') WHERE name = 'held'",
            [],
            |_| Ok(()),
        )
        .optional()?;
    if held.is_none() {
        connection.execute(
            "ALTER TABLE deliveries ADD COLUMN held INTEGER NOT NULL DEFAULT 0",
            [],
        )?;
    }
    let outcome = connection
        .query_row(
            "SELECT 1 FROM pragma_table_info('deliveries') WHERE name = 'outcome'",
            [],
            |_| Ok(()),
        )
        .optional()?;
    if outcome.is_none() {
        connection.execute("ALTER TABLE deliveries ADD COLUMN outcome TEXT", [])?;
    }
    for table in ["twitch_assistants", "kick_assistants"] {
        let edit_tips = connection
            .query_row(
                &format!("SELECT 1 FROM pragma_table_info('{table}') WHERE name = 'edit_tips'"),
                [],
                |_| Ok(()),
            )
            .optional()?;
        if edit_tips.is_some() {
            connection.execute(
                &format!("ALTER TABLE {table} RENAME COLUMN edit_tips TO edit_settings"),
                [],
            )?;
        }
        let secrets = connection
            .query_row(
                &format!("SELECT 1 FROM pragma_table_info('{table}') WHERE name = 'secrets'"),
                [],
                |_| Ok(()),
            )
            .optional()?;
        if secrets.is_none() {
            connection.execute(
                &format!("ALTER TABLE {table} ADD COLUMN secrets INTEGER NOT NULL DEFAULT 0"),
                [],
            )?;
        }
    }
    connection.execute(
        "UPDATE places SET links = (
             SELECT json_group_array(
                 CASE link.type WHEN 'text' THEN json_object('url', link.value)
                 ELSE json(link.value) END
             )
             FROM json_each(places.links) AS link
         )
         WHERE EXISTS (SELECT 1 FROM json_each(places.links) WHERE type = 'text')",
        [],
    )?;
    let position = connection
        .query_row(
            "SELECT 1 FROM pragma_table_info('places') WHERE name = 'x'",
            [],
            |_| Ok(()),
        )
        .optional()?;
    if position.is_none() {
        connection.execute_batch(
            "ALTER TABLE places ADD COLUMN x REAL;
             ALTER TABLE places ADD COLUMN y REAL;",
        )?;
    }
    let unplaced: Vec<(String, f64, f64)> = connection
        .prepare("SELECT id, latitude, longitude FROM places WHERE x IS NULL")?
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?
        .collect::<rusqlite::Result<_>>()?;
    for (id, latitude, longitude) in unplaced {
        let (x, y) = mercator(latitude, longitude);
        connection.execute(
            "UPDATE places SET x = ?2, y = ?3 WHERE id = ?1",
            params![id, x, y],
        )?;
    }
    connection.execute_batch(
        "CREATE INDEX IF NOT EXISTS places_x_y ON places (x, y);
         CREATE INDEX IF NOT EXISTS places_date ON places (date);",
    )?;
    Ok(())
}

pub fn query_all<T, C: FromIterator<T> + Default>(
    connection: &Connection,
    sql: &str,
    params: impl Params,
    map: impl FnMut(&Row) -> rusqlite::Result<T>,
    what: impl Display,
) -> C {
    connection
        .prepare_cached(sql)
        .and_then(|mut statement| statement.query_map(params, map)?.collect())
        .unwrap_or_else(|error| {
            warn!("failed to {what}: {error:#}");
            C::default()
        })
}

impl Database {
    pub fn open(path: Option<&Path>) -> Result<Arc<Self>> {
        let connection = match path {
            Some(path) => Connection::open(path)
                .with_context(|| format!("failed to open {}", path.display()))?,
            None => Connection::open_in_memory()?,
        };
        connection
            .execute_batch(
                "PRAGMA journal_mode = WAL;
                 PRAGMA synchronous = NORMAL;
                 CREATE TABLE IF NOT EXISTS accounts (
                     id TEXT PRIMARY KEY,
                     page_id TEXT,
                     moblin_key TEXT,
                     sessions INTEGER NOT NULL,
                     merchant_id TEXT,
                     paypal_tracking_id TEXT,
                     stripe_account_id TEXT,
                     stripe_ready INTEGER NOT NULL DEFAULT 0,
                     premium INTEGER NOT NULL DEFAULT 0,
                     handle TEXT
                 );
                 DROP INDEX IF EXISTS accounts_page_id;
                 CREATE UNIQUE INDEX IF NOT EXISTS accounts_page_id_unique ON accounts (page_id);
                 CREATE UNIQUE INDEX IF NOT EXISTS accounts_moblin_key ON accounts (moblin_key);
                 CREATE TABLE IF NOT EXISTS devices (
                     account TEXT NOT NULL,
                     id TEXT NOT NULL,
                     name TEXT NOT NULL,
                     last_seen INTEGER NOT NULL,
                     PRIMARY KEY (account, id)
                 );
                 CREATE TABLE IF NOT EXISTS twitch_assistants (
                     broadcaster TEXT NOT NULL,
                     assistant TEXT NOT NULL,
                     login TEXT NOT NULL,
                     name TEXT NOT NULL,
                     preview INTEGER NOT NULL DEFAULT 0,
                     go_live INTEGER NOT NULL DEFAULT 0,
                     edit_settings INTEGER NOT NULL DEFAULT 0,
                     remote_control INTEGER NOT NULL DEFAULT 0,
                     secrets INTEGER NOT NULL DEFAULT 0,
                     PRIMARY KEY (broadcaster, assistant)
                 );
                 CREATE INDEX IF NOT EXISTS twitch_assistants_assistant ON twitch_assistants (assistant);
                 CREATE TABLE IF NOT EXISTS pages (
                     id TEXT PRIMARY KEY,
                     settings TEXT NOT NULL
                 );
                 CREATE TABLE IF NOT EXISTS page_images (
                     id TEXT PRIMARY KEY,
                     version TEXT NOT NULL,
                     data BLOB NOT NULL
                 );
                 CREATE TABLE IF NOT EXISTS page_icons (
                     id TEXT PRIMARY KEY,
                     icon TEXT NOT NULL
                 );
                 CREATE TABLE IF NOT EXISTS monitor_layouts (
                     account TEXT NOT NULL,
                     page TEXT NOT NULL,
                     layout TEXT NOT NULL,
                     updated_at INTEGER NOT NULL,
                     PRIMARY KEY (account, page)
                 );
                 CREATE INDEX IF NOT EXISTS monitor_layouts_page ON monitor_layouts (page);
                 CREATE TABLE IF NOT EXISTS places (
                     id TEXT PRIMARY KEY,
                     page TEXT NOT NULL,
                     latitude REAL NOT NULL,
                     longitude REAL NOT NULL,
                     name TEXT NOT NULL,
                     date TEXT,
                     text TEXT,
                     links TEXT NOT NULL,
                     x REAL,
                     y REAL
                 );
                 CREATE INDEX IF NOT EXISTS places_page ON places (page);
                 CREATE TABLE IF NOT EXISTS place_tags (
                     place TEXT NOT NULL,
                     tag TEXT NOT NULL,
                     position INTEGER NOT NULL,
                     PRIMARY KEY (place, tag)
                 );
                 CREATE INDEX IF NOT EXISTS place_tags_tag ON place_tags (tag);
                 CREATE TABLE IF NOT EXISTS assistant_activity (
                     account TEXT NOT NULL,
                     page TEXT NOT NULL,
                     at INTEGER NOT NULL,
                     remote_control_at INTEGER,
                     PRIMARY KEY (account, page)
                 );
                 CREATE INDEX IF NOT EXISTS assistant_activity_page ON assistant_activity (page);
                 CREATE TABLE IF NOT EXISTS orders (
                     id TEXT PRIMARY KEY,
                     streamer TEXT NOT NULL,
                     state TEXT NOT NULL,
                     created_at INTEGER NOT NULL,
                     updated_at INTEGER NOT NULL,
                     details TEXT NOT NULL,
                     kind TEXT
                 );
                 CREATE INDEX IF NOT EXISTS orders_created ON orders (created_at) WHERE state = 'created';
                 CREATE INDEX IF NOT EXISTS orders_capturing ON orders (updated_at) WHERE state = 'capturing';
                 CREATE TABLE IF NOT EXISTS deliveries (
                     request_id TEXT PRIMARY KEY,
                     streamer TEXT NOT NULL,
                     requested_at INTEGER NOT NULL,
                     item TEXT NOT NULL,
                     delivered TEXT NOT NULL DEFAULT '[]',
                     failure TEXT,
                     finished INTEGER NOT NULL DEFAULT 0,
                     test TEXT,
                     resends INTEGER NOT NULL DEFAULT 0,
                     held INTEGER NOT NULL DEFAULT 0,
                     outcome TEXT
                 );
                 CREATE TABLE IF NOT EXISTS subscriber_allowances (
                     page TEXT NOT NULL,
                     viewer TEXT NOT NULL,
                     kind TEXT NOT NULL,
                     month TEXT NOT NULL,
                     count INTEGER NOT NULL,
                     PRIMARY KEY (page, viewer, kind, month)
                 );
                 CREATE TABLE IF NOT EXISTS counters (
                     name TEXT NOT NULL,
                     day TEXT NOT NULL,
                     value INTEGER NOT NULL,
                     PRIMARY KEY (name, day)
                 );
                 CREATE INDEX IF NOT EXISTS orders_recent ON orders (streamer, kind, state, updated_at);
                 CREATE INDEX IF NOT EXISTS deliveries_streamer ON deliveries (streamer, test);
                 CREATE INDEX IF NOT EXISTS deliveries_unfinished ON deliveries (requested_at) WHERE NOT finished;
                 CREATE TABLE IF NOT EXISTS identities (
                     platform TEXT NOT NULL,
                     user_id TEXT NOT NULL,
                     account TEXT NOT NULL,
                     login TEXT NOT NULL,
                     name TEXT NOT NULL,
                     avatar TEXT,
                     PRIMARY KEY (platform, user_id)
                 );
                 CREATE INDEX IF NOT EXISTS identities_account ON identities (account);
                 CREATE INDEX IF NOT EXISTS identities_login ON identities (platform, login);
                 CREATE TABLE IF NOT EXISTS kick_assistants (
                     broadcaster TEXT NOT NULL,
                     assistant TEXT NOT NULL,
                     login TEXT NOT NULL,
                     name TEXT NOT NULL,
                     preview INTEGER NOT NULL DEFAULT 0,
                     go_live INTEGER NOT NULL DEFAULT 0,
                     edit_settings INTEGER NOT NULL DEFAULT 0,
                     remote_control INTEGER NOT NULL DEFAULT 0,
                     secrets INTEGER NOT NULL DEFAULT 0,
                     PRIMARY KEY (broadcaster, assistant)
                 );
                 CREATE INDEX IF NOT EXISTS kick_assistants_assistant ON kick_assistants (assistant);
                 CREATE TABLE IF NOT EXISTS server_settings (
                     name TEXT PRIMARY KEY,
                     value TEXT NOT NULL
                 );
                 CREATE TABLE IF NOT EXISTS allowed_identities (
                     platform TEXT NOT NULL,
                     user_id TEXT NOT NULL,
                     login TEXT NOT NULL,
                     name TEXT NOT NULL,
                     avatar TEXT,
                     at INTEGER NOT NULL,
                     PRIMARY KEY (platform, user_id)
                 );
                 CREATE TABLE IF NOT EXISTS sign_in_requests (
                     platform TEXT NOT NULL,
                     user_id TEXT NOT NULL,
                     login TEXT NOT NULL,
                     name TEXT NOT NULL,
                     avatar TEXT,
                     at INTEGER NOT NULL,
                     PRIMARY KEY (platform, user_id)
                 );",
            )
            .context("failed to create the database tables")?;
        migrate(&connection).context("failed to migrate the database")?;
        connection.set_prepared_statement_cache_capacity(64);
        Ok(Arc::new(Self {
            connection: Mutex::new(connection),
            path: path.map(Path::to_path_buf),
        }))
    }

    pub fn lock(&self) -> MutexGuard<'_, Connection> {
        self.connection.lock().unwrap()
    }

    pub fn files(&self) -> Vec<(String, u64)> {
        let Some(path) = &self.path else {
            return vec![];
        };
        let name = path
            .file_name()
            .map(|name| name.to_string_lossy().into_owned())
            .unwrap_or_default();
        ["", "-wal", "-shm"]
            .into_iter()
            .filter_map(|suffix| {
                let metadata = std::fs::metadata(format!("{}{suffix}", path.display())).ok()?;
                Some((format!("{name}{suffix}"), metadata.len()))
            })
            .collect()
    }
}

#[cfg(test)]
#[path = "tests/database.rs"]
pub mod tests;
