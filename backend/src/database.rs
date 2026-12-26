use std::ops::Deref;
use std::path::{Path, PathBuf};
use std::sync::mpsc::{Receiver, SyncSender, sync_channel};
use std::sync::{Arc, Mutex, MutexGuard};

use std::fmt::Display;

use anyhow::{Context, Result};
use log::warn;
use rusqlite::{Connection, OpenFlags, OptionalExtension, Params, Row, params};

use crate::accounts::{free_handle, reserved_handle, valid_handle};
use crate::auto_clips::adopt;
use crate::deliveries::now;
use crate::places::{cell, first_image};

pub struct Database {
    connection: Mutex<Connection>,
    free: Mutex<Receiver<Connection>>,
    returned: SyncSender<Connection>,
    path: PathBuf,
}

pub struct Reader<'a> {
    connection: Option<Connection>,
    returned: &'a SyncSender<Connection>,
}

impl Deref for Reader<'_> {
    type Target = Connection;

    fn deref(&self) -> &Connection {
        self.connection.as_ref().unwrap()
    }
}

impl Drop for Reader<'_> {
    fn drop(&mut self) {
        if let Some(connection) = self.connection.take() {
            let _ = self.returned.send(connection);
        }
    }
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
    let banned = connection
        .query_row(
            "SELECT 1 FROM pragma_table_info('accounts') WHERE name = 'banned'",
            [],
            |_| Ok(()),
        )
        .optional()?;
    if banned.is_none() {
        connection.execute(
            "ALTER TABLE accounts ADD COLUMN banned INTEGER NOT NULL DEFAULT 0",
            [],
        )?;
    }
    let verified = connection
        .query_row(
            "SELECT 1 FROM pragma_table_info('accounts') WHERE name = 'verified'",
            [],
            |_| Ok(()),
        )
        .optional()?;
    if verified.is_none() {
        connection.execute(
            "ALTER TABLE accounts ADD COLUMN verified INTEGER NOT NULL DEFAULT 0",
            [],
        )?;
    }
    let auto_clips = connection
        .query_row(
            "SELECT 1 FROM pragma_table_info('accounts') WHERE name = 'auto_clips'",
            [],
            |_| Ok(()),
        )
        .optional()?;
    if auto_clips.is_none() {
        connection.execute(
            "ALTER TABLE accounts ADD COLUMN auto_clips INTEGER NOT NULL DEFAULT 0",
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
    let logins: Vec<(String, Option<String>)> = connection
        .prepare(
            "SELECT accounts.id, login FROM accounts
             LEFT JOIN identities ON identities.account = accounts.id
             WHERE handle IS NULL
             ORDER BY platform = 'twitch' DESC, platform, accounts.rowid",
        )?
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?
        .collect::<rusqlite::Result<_>>()?;
    for exact in [true, false] {
        for (account, login) in &logins {
            let login = login.as_deref().unwrap_or_default();
            let handle = if exact {
                login.trim().to_lowercase()
            } else {
                free_handle(connection, login)?
            };
            if valid_handle(&handle) && !reserved_handle(&handle) {
                connection.execute(
                    "UPDATE accounts SET handle = ?2 WHERE id = ?1 AND handle IS NULL
                     AND NOT EXISTS (SELECT 1 FROM accounts WHERE handle = ?2)",
                    params![account, handle],
                )?;
            }
        }
    }
    let display_name = connection
        .query_row(
            "SELECT 1 FROM pragma_table_info('accounts') WHERE name = 'display_name'",
            [],
            |_| Ok(()),
        )
        .optional()?;
    if display_name.is_none() {
        connection.execute("ALTER TABLE accounts ADD COLUMN display_name TEXT", [])?;
    }
    let display_name_key = connection
        .query_row(
            "SELECT 1 FROM pragma_table_info('accounts') WHERE name = 'display_name_key'",
            [],
            |_| Ok(()),
        )
        .optional()?;
    if display_name_key.is_none() {
        connection.execute("ALTER TABLE accounts ADD COLUMN display_name_key TEXT", [])?;
        let named: Vec<(String, String)> = connection
            .prepare("SELECT id, display_name FROM accounts WHERE display_name IS NOT NULL")?
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?
            .collect::<rusqlite::Result<_>>()?;
        for (account, display_name) in named {
            connection.execute(
                "UPDATE accounts SET display_name_key = ?2 WHERE id = ?1",
                params![account, display_name.to_lowercase()],
            )?;
        }
    }
    connection.execute(
        "CREATE INDEX IF NOT EXISTS accounts_display_name_key ON accounts (display_name_key)",
        [],
    )?;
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
    let preview = connection
        .query_row(
            "SELECT 1 FROM pragma_table_info('app_grants') WHERE name = 'preview'",
            [],
            |_| Ok(()),
        )
        .optional()?;
    if preview.is_none() {
        connection.execute(
            "ALTER TABLE app_grants ADD COLUMN preview INTEGER NOT NULL DEFAULT 0",
            [],
        )?;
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
        let ai_apps = connection
            .query_row(
                &format!("SELECT 1 FROM pragma_table_info('{table}') WHERE name = 'ai_apps'"),
                [],
                |_| Ok(()),
            )
            .optional()?;
        if ai_apps.is_none() {
            connection.execute(
                &format!("ALTER TABLE {table} ADD COLUMN ai_apps INTEGER NOT NULL DEFAULT 0"),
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
    for (table, column) in [("places", "cell"), ("place_tags", "cell")] {
        let found = connection
            .query_row(
                &format!("SELECT 1 FROM pragma_table_info('{table}') WHERE name = '{column}'"),
                [],
                |_| Ok(()),
            )
            .optional()?;
        if found.is_none() {
            connection
                .execute_batch(&format!("ALTER TABLE {table} ADD COLUMN {column} INTEGER;"))?;
        }
    }
    let pictured = connection
        .query_row(
            "SELECT 1 FROM pragma_table_info('places') WHERE name = 'picture'",
            [],
            |_| Ok(()),
        )
        .optional()?;
    if pictured.is_none() {
        connection.execute_batch("ALTER TABLE places ADD COLUMN picture TEXT;")?;
        let linked: Vec<(String, String)> = connection
            .prepare("SELECT id, links FROM places")?
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?
            .collect::<rusqlite::Result<_>>()?;
        for (id, links) in linked {
            if let Some(picture) = first_image(&links) {
                connection.execute(
                    "UPDATE places SET picture = ?2 WHERE id = ?1",
                    params![id, picture],
                )?;
            }
        }
    }
    let ended = connection
        .query_row(
            "SELECT 1 FROM pragma_table_info('places') WHERE name = 'end_date'",
            [],
            |_| Ok(()),
        )
        .optional()?;
    if ended.is_none() {
        connection.execute_batch("ALTER TABLE places ADD COLUMN end_date TEXT;")?;
    }
    let spotted = connection
        .query_row(
            "SELECT 1 FROM pragma_table_info('places') WHERE name = 'spots'",
            [],
            |_| Ok(()),
        )
        .optional()?;
    if spotted.is_none() {
        connection
            .execute_batch("ALTER TABLE places ADD COLUMN spots TEXT NOT NULL DEFAULT '[]';")?;
    }
    let handed_over = connection
        .query_row(
            "SELECT 1 FROM pragma_table_info('place_auto_clips') WHERE name = 'removed'",
            [],
            |_| Ok(()),
        )
        .optional()?;
    if handed_over.is_none() {
        connection.execute_batch(
            "ALTER TABLE place_auto_clips ADD COLUMN description TEXT;
             ALTER TABLE place_auto_clips ADD COLUMN removed INTEGER NOT NULL DEFAULT 0;",
        )?;
        let places: Vec<(String, String)> = query_all(
            connection,
            "SELECT id, links FROM places WHERE id IN (SELECT place FROM place_auto_clips)",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
            "read the places with added clips",
        );
        for (place, links) in places {
            adopt(connection, &place, &links)?;
        }
    }
    connection.execute_batch(
        "DROP INDEX IF EXISTS places_x_y;
         DROP INDEX IF EXISTS place_tags_tag;",
    )?;
    for column in ["x", "y"] {
        let found = connection
            .query_row(
                &format!("SELECT 1 FROM pragma_table_info('places') WHERE name = '{column}'"),
                [],
                |_| Ok(()),
            )
            .optional()?;
        if found.is_some() {
            connection.execute_batch(&format!("ALTER TABLE places DROP COLUMN {column};"))?;
        }
    }
    let verified = connection
        .query_row(
            "SELECT 1 FROM pragma_table_info('places') WHERE name = 'verified'",
            [],
            |_| Ok(()),
        )
        .optional()?;
    if verified.is_none() {
        connection.execute_batch(
            "ALTER TABLE places ADD COLUMN verified INTEGER NOT NULL DEFAULT 0;
             UPDATE places SET verified = 1
             WHERE page IN (SELECT page_id FROM accounts WHERE verified);",
        )?;
    }
    let updated = connection
        .query_row(
            "SELECT 1 FROM pragma_table_info('places') WHERE name = 'updated_at'",
            [],
            |_| Ok(()),
        )
        .optional()?;
    if updated.is_none() {
        connection.execute_batch(
            "ALTER TABLE places ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0;",
        )?;
        connection.execute(
            "UPDATE places SET updated_at = ?1 - ((SELECT max(rowid) FROM places) - rowid)",
            [now()],
        )?;
    }
    let public = connection
        .query_row(
            "SELECT 1 FROM pragma_table_info('places') WHERE name = 'public'",
            [],
            |_| Ok(()),
        )
        .optional()?;
    if public.is_none() {
        connection
            .execute_batch("ALTER TABLE places ADD COLUMN public INTEGER NOT NULL DEFAULT 1;")?;
    }
    let unplaced: Vec<(String, f64, f64)> = connection
        .prepare("SELECT id, latitude, longitude FROM places WHERE cell IS NULL")?
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?
        .collect::<rusqlite::Result<_>>()?;
    for (id, latitude, longitude) in unplaced {
        connection.execute(
            "UPDATE places SET cell = ?2 WHERE id = ?1",
            params![id, cell(latitude, longitude)],
        )?;
    }
    connection.execute_batch(
        "UPDATE place_tags SET cell = (SELECT cell FROM places WHERE id = place)
         WHERE cell IS NULL;
         DROP INDEX IF EXISTS places_cell;
         CREATE INDEX IF NOT EXISTS places_cell_days
             ON places (cell, latitude, longitude, date, end_date);
         CREATE INDEX IF NOT EXISTS places_verified_cell
             ON places (cell, latitude, longitude, date, end_date) WHERE verified = 1;
         CREATE INDEX IF NOT EXISTS places_date ON places (date);
         CREATE INDEX IF NOT EXISTS places_updated ON places (updated_at);
         CREATE INDEX IF NOT EXISTS places_date_cell ON places (date, cell);
         CREATE INDEX IF NOT EXISTS place_tags_tag_cell ON place_tags (tag, cell, place);
         CREATE INDEX IF NOT EXISTS place_tags_cell ON place_tags (cell, tag);",
    )?;
    let counted = connection
        .query_row(
            "SELECT 1 FROM sqlite_master WHERE name = 'tag_counts'",
            [],
            |_| Ok(()),
        )
        .optional()?;
    if counted.is_none() {
        connection.execute_batch(
            "CREATE TABLE tag_counts (
                 tag TEXT PRIMARY KEY,
                 count INTEGER NOT NULL
             ) WITHOUT ROWID;
             INSERT INTO tag_counts SELECT tag, count(*) FROM place_tags GROUP BY tag;",
        )?;
    }
    let moved = connection
        .query_row(
            "SELECT 1 FROM sqlite_master WHERE name = 'place_tags_placed'",
            [],
            |_| Ok(()),
        )
        .optional()?;
    if moved.is_none() {
        connection.execute_batch(
            "BEGIN;
             DROP TRIGGER IF EXISTS place_tags_added;
             DROP TRIGGER IF EXISTS place_tags_removed;
             DELETE FROM tag_counts;
             INSERT INTO tag_counts SELECT tag, count(*) FROM place_tags WHERE cell >= 0 GROUP BY tag;
             CREATE TRIGGER place_tags_added AFTER INSERT ON place_tags WHEN new.cell >= 0 BEGIN
                 INSERT INTO tag_counts (tag, count) VALUES (new.tag, 1)
                 ON CONFLICT (tag) DO UPDATE SET count = count + 1;
             END;
             CREATE TRIGGER place_tags_removed AFTER DELETE ON place_tags WHEN old.cell >= 0 BEGIN
                 UPDATE tag_counts SET count = count - 1 WHERE tag = old.tag;
                 DELETE FROM tag_counts WHERE tag = old.tag AND count < 1;
             END;
             CREATE TRIGGER place_tags_hidden AFTER UPDATE OF cell ON place_tags
             WHEN old.cell >= 0 AND new.cell < 0 BEGIN
                 UPDATE tag_counts SET count = count - 1 WHERE tag = old.tag;
                 DELETE FROM tag_counts WHERE tag = old.tag AND count < 1;
             END;
             CREATE TRIGGER place_tags_placed AFTER UPDATE OF cell ON place_tags
             WHEN old.cell < 0 AND new.cell >= 0 BEGIN
                 INSERT INTO tag_counts (tag, count) VALUES (new.tag, 1)
                 ON CONFLICT (tag) DO UPDATE SET count = count + 1;
             END;
             COMMIT;",
        )?;
    }
    let queued = connection
        .query_row(
            "SELECT 1 FROM sqlite_master WHERE name = 'unpictured_places'",
            [],
            |_| Ok(()),
        )
        .optional()?;
    if queued.is_none() {
        connection.execute_batch(
            "BEGIN;
             CREATE TABLE unpictured_places (place TEXT PRIMARY KEY);
             INSERT INTO unpictured_places
             SELECT id FROM places WHERE links != '[]' AND (picture IS NULL OR spots != '[]')
                 AND NOT EXISTS (SELECT 1 FROM place_auto_clips WHERE place = places.id);
             COMMIT;",
        )?;
    }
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
    pub fn open(path: &Path) -> Result<Arc<Self>> {
        let connection =
            Connection::open(path).with_context(|| format!("failed to open {}", path.display()))?;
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
                     handle TEXT,
                     display_name TEXT,
                     display_name_key TEXT,
                     banned INTEGER NOT NULL DEFAULT 0,
                     verified INTEGER NOT NULL DEFAULT 0,
                     auto_clips INTEGER NOT NULL DEFAULT 0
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
                     ai_apps INTEGER NOT NULL DEFAULT 0,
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
                     cell INTEGER,
                     picture TEXT,
                     end_date TEXT,
                     verified INTEGER NOT NULL DEFAULT 0,
                     spots TEXT NOT NULL DEFAULT '[]',
                     updated_at INTEGER NOT NULL DEFAULT 0,
                     public INTEGER NOT NULL DEFAULT 1
                 );
                 CREATE INDEX IF NOT EXISTS places_page ON places (page);
                 CREATE TABLE IF NOT EXISTS backups (
                     id TEXT PRIMARY KEY,
                     page TEXT NOT NULL,
                     at INTEGER NOT NULL,
                     cause TEXT NOT NULL,
                     places INTEGER NOT NULL,
                     hash BLOB NOT NULL,
                     data BLOB NOT NULL
                 );
                 CREATE INDEX IF NOT EXISTS backups_page ON backups (page);
                 CREATE TABLE IF NOT EXISTS place_tags (
                     place TEXT NOT NULL,
                     tag TEXT NOT NULL,
                     position INTEGER NOT NULL,
                     cell INTEGER,
                     PRIMARY KEY (place, tag)
                 );
                 CREATE TABLE IF NOT EXISTS place_auto_clips (
                     place TEXT NOT NULL,
                     slug TEXT NOT NULL,
                     thumbnail TEXT,
                     description TEXT,
                     removed INTEGER NOT NULL DEFAULT 0,
                     PRIMARY KEY (place, slug)
                 );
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
                     ai_apps INTEGER NOT NULL DEFAULT 0,
                     PRIMARY KEY (broadcaster, assistant)
                 );
                 CREATE INDEX IF NOT EXISTS kick_assistants_assistant ON kick_assistants (assistant);
                 CREATE TABLE IF NOT EXISTS app_grants (
                     id TEXT PRIMARY KEY,
                     account TEXT NOT NULL,
                     sessions INTEGER NOT NULL,
                     name TEXT NOT NULL,
                     address TEXT,
                     control INTEGER NOT NULL,
                     edit INTEGER NOT NULL,
                     go_live INTEGER NOT NULL,
                     token INTEGER NOT NULL,
                     created_at INTEGER NOT NULL,
                     last_used INTEGER,
                     client TEXT,
                     secret TEXT NOT NULL,
                     previous TEXT,
                     rotated_at INTEGER NOT NULL DEFAULT 0,
                     preview INTEGER NOT NULL DEFAULT 0
                 );
                 CREATE INDEX IF NOT EXISTS app_grants_account ON app_grants (account);
                 CREATE UNIQUE INDEX IF NOT EXISTS app_grants_secret ON app_grants (secret);
                 CREATE INDEX IF NOT EXISTS app_grants_previous ON app_grants (previous);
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
        let count = std::thread::available_parallelism().map_or(4, usize::from);
        let (returned, free) = sync_channel(count);
        for _ in 0..count {
            let reader = Connection::open_with_flags(
                path,
                OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
            )
            .with_context(|| format!("failed to open {} for reading", path.display()))?;
            reader.set_prepared_statement_cache_capacity(64);
            let _ = returned.send(reader);
        }
        Ok(Arc::new(Self {
            connection: Mutex::new(connection),
            free: Mutex::new(free),
            returned,
            path: path.to_path_buf(),
        }))
    }

    pub fn lock(&self) -> MutexGuard<'_, Connection> {
        self.connection.lock().unwrap()
    }

    pub fn read(&self) -> Reader<'_> {
        Reader {
            connection: Some(self.free.lock().unwrap().recv().unwrap()),
            returned: &self.returned,
        }
    }

    pub fn files(&self) -> Vec<(String, u64)> {
        let name = self
            .path
            .file_name()
            .map(|name| name.to_string_lossy().into_owned())
            .unwrap_or_default();
        ["", "-wal", "-shm"]
            .into_iter()
            .filter_map(|suffix| {
                let metadata =
                    std::fs::metadata(format!("{}{suffix}", self.path.display())).ok()?;
                Some((format!("{name}{suffix}"), metadata.len()))
            })
            .collect()
    }
}

#[cfg(test)]
#[path = "tests/database.rs"]
pub mod tests;
