use super::*;
use std::sync::OnceLock;

pub fn temporary_path(name: &str) -> std::path::PathBuf {
    let path =
        std::env::temp_dir().join(format!("moblin-cloud-{name}-{}.sqlite", std::process::id()));
    remove(&path);
    path
}

fn old(name: &str, sql: &str) -> PathBuf {
    let path = temporary_path(name);
    Connection::open(&path).unwrap().execute_batch(sql).unwrap();
    path
}

pub fn remove(path: &Path) {
    for suffix in ["", "-wal", "-shm"] {
        let _ = std::fs::remove_file(format!("{}{suffix}", path.display()));
    }
}

#[test]
fn files_are_the_files_on_disk() {
    let path = temporary_path("size");
    let database = Database::open(&path).unwrap();
    database
        .lock()
        .execute("INSERT INTO pages (id, settings) VALUES ('a', '{}')", [])
        .unwrap();
    let name = path.file_name().unwrap().to_string_lossy().into_owned();
    let expected: Vec<(String, u64)> = ["", "-wal", "-shm"]
        .into_iter()
        .filter_map(|suffix| {
            let metadata = std::fs::metadata(format!("{}{suffix}", path.display())).ok()?;
            Some((format!("{name}{suffix}"), metadata.len()))
        })
        .collect();
    assert!(expected.len() > 1);
    assert_eq!(database.files(), expected);
    drop(database);
    remove(&path);
}

#[test]
fn tables_are_listed_with_their_rows() {
    let path = temporary_path("tables");
    let database = Database::open(&path).unwrap();
    database
        .lock()
        .execute(
            "INSERT INTO pages (id, settings) VALUES ('a', '{}'), ('b', '{}')",
            [],
        )
        .unwrap();
    let tables = database.tables();
    assert_eq!(tables[0], ("pages".to_string(), 2));
    assert!(tables.contains(&("accounts".to_string(), 0)));
    assert!(tables.iter().all(|(name, _)| !name.starts_with("sqlite_")));
    assert!(
        tables
            .windows(2)
            .all(|pair| pair[0].1 > pair[1].1 || (pair[0].1 == pair[1].1 && pair[0].0 < pair[1].0))
    );
    drop(database);
    remove(&path);
}

#[test]
fn the_old_page_id_index_is_dropped() {
    let path = old("index", "CREATE TABLE accounts (id TEXT PRIMARY KEY, page_id TEXT, moblin_key TEXT, sessions INTEGER NOT NULL DEFAULT 0, merchant_id TEXT, paypal_tracking_id TEXT, stripe_account_id TEXT, stripe_ready INTEGER NOT NULL DEFAULT 0);
             CREATE INDEX accounts_page_id ON accounts (page_id);
             INSERT INTO accounts (id, page_id) VALUES ('1', 'p'), ('2', 'p');");
    assert!(Database::open(&path).is_err());
    Connection::open(&path)
        .unwrap()
        .execute("DELETE FROM accounts WHERE id = '2'", [])
        .unwrap();
    let database = Database::open(&path).unwrap();
    let indexes: Vec<String> = database
        .lock()
        .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'accounts' ORDER BY name")
        .unwrap()
        .query_map([], |row| row.get(0))
        .unwrap()
        .collect::<rusqlite::Result<_>>()
        .unwrap();
    assert_eq!(
        indexes,
        [
            "accounts_display_name_key",
            "accounts_handle",
            "accounts_moblin_key",
            "accounts_page_id_unique",
            "sqlite_autoindex_accounts_1"
        ]
    );
    remove(&path);
}

#[test]
fn accounts_get_the_premium_column() {
    let path = old("premium", "CREATE TABLE accounts (id TEXT PRIMARY KEY, page_id TEXT, moblin_key TEXT, sessions INTEGER NOT NULL, merchant_id TEXT, paypal_tracking_id TEXT, stripe_account_id TEXT, stripe_ready INTEGER NOT NULL DEFAULT 0);
             INSERT INTO accounts (id, page_id, moblin_key, sessions) VALUES ('1', 'p', 'k', 0);");
    for _ in 0..2 {
        let database = Database::open(&path).unwrap();
        let premium: bool = database
            .lock()
            .query_row("SELECT premium FROM accounts WHERE id = '1'", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert!(!premium);
    }
    remove(&path);
}

#[test]
fn accounts_get_the_verified_column() {
    let path = old("verified", "CREATE TABLE accounts (id TEXT PRIMARY KEY, page_id TEXT, moblin_key TEXT, sessions INTEGER NOT NULL, merchant_id TEXT, paypal_tracking_id TEXT, stripe_account_id TEXT, stripe_ready INTEGER NOT NULL DEFAULT 0, premium INTEGER NOT NULL DEFAULT 0, handle TEXT, display_name TEXT, display_name_key TEXT, banned INTEGER NOT NULL DEFAULT 0);
             INSERT INTO accounts (id, page_id, moblin_key, sessions, handle) VALUES ('1', 'p', 'k', 0, 'erik');");
    for verified in [false, true] {
        let database = Database::open(&path).unwrap();
        let connection = database.lock();
        let saved: bool = connection
            .query_row("SELECT verified FROM accounts WHERE id = '1'", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(saved, verified);
        connection
            .execute("UPDATE accounts SET verified = 1 WHERE id = '1'", [])
            .unwrap();
    }
    remove(&path);
}

#[test]
fn places_get_the_verified_column_from_their_account() {
    let path = old("verified-places", "CREATE TABLE accounts (id TEXT PRIMARY KEY, page_id TEXT, moblin_key TEXT, sessions INTEGER NOT NULL, merchant_id TEXT, paypal_tracking_id TEXT, stripe_account_id TEXT, stripe_ready INTEGER NOT NULL DEFAULT 0, premium INTEGER NOT NULL DEFAULT 0, handle TEXT, display_name TEXT, display_name_key TEXT, banned INTEGER NOT NULL DEFAULT 0, verified INTEGER NOT NULL DEFAULT 0);
             INSERT INTO accounts (id, page_id, moblin_key, sessions, handle, verified) VALUES ('1', 'p', 'k', 0, 'erik', 1), ('2', 'q', 'l', 0, 'adam', 0);
             CREATE TABLE places (id TEXT PRIMARY KEY, page TEXT NOT NULL, latitude REAL NOT NULL, longitude REAL NOT NULL, name TEXT NOT NULL, date TEXT, text TEXT, links TEXT NOT NULL, cell INTEGER, picture TEXT, end_date TEXT);
             INSERT INTO places (id, page, latitude, longitude, name, links) VALUES ('a', 'p', 1, 2, 'Home', '[]'), ('b', 'q', 1, 2, 'Away', '[]');");
    for _ in 0..2 {
        let database = Database::open(&path).unwrap();
        let verified: Vec<(String, bool)> = query_all(
            &database.lock(),
            "SELECT id, verified FROM places ORDER BY id",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
            "read places",
        );
        assert_eq!(
            verified,
            [("a".to_string(), true), ("b".to_string(), false)]
        );
    }
    remove(&path);
}

#[test]
fn accounts_get_the_banned_column() {
    let path = old("banned", "CREATE TABLE accounts (id TEXT PRIMARY KEY, page_id TEXT, moblin_key TEXT, sessions INTEGER NOT NULL, merchant_id TEXT, paypal_tracking_id TEXT, stripe_account_id TEXT, stripe_ready INTEGER NOT NULL DEFAULT 0, premium INTEGER NOT NULL DEFAULT 0, handle TEXT, display_name TEXT, display_name_key TEXT);
             INSERT INTO accounts (id, page_id, moblin_key, sessions, handle) VALUES ('1', 'p', 'k', 0, 'erik');");
    for banned in [false, true] {
        let database = Database::open(&path).unwrap();
        let connection = database.lock();
        let saved: bool = connection
            .query_row("SELECT banned FROM accounts WHERE id = '1'", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(saved, banned);
        connection
            .execute("UPDATE accounts SET banned = 1 WHERE id = '1'", [])
            .unwrap();
    }
    remove(&path);
}

#[test]
fn accounts_get_the_display_name_column() {
    let path = old("display-name", "CREATE TABLE accounts (id TEXT PRIMARY KEY, page_id TEXT, moblin_key TEXT, sessions INTEGER NOT NULL, merchant_id TEXT, paypal_tracking_id TEXT, stripe_account_id TEXT, stripe_ready INTEGER NOT NULL DEFAULT 0, premium INTEGER NOT NULL DEFAULT 0, handle TEXT);
             INSERT INTO accounts (id, page_id, moblin_key, sessions, handle) VALUES ('1', 'p', 'k', 0, 'erik');");
    for shown in [None, Some("Erik")] {
        let database = Database::open(&path).unwrap();
        let connection = database.lock();
        let display_name: Option<String> = connection
            .query_row(
                "SELECT display_name FROM accounts WHERE id = '1'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(display_name.as_deref(), shown);
        connection
            .execute(
                "UPDATE accounts SET display_name = 'Erik' WHERE id = '1'",
                [],
            )
            .unwrap();
    }
    remove(&path);
}

#[test]
fn old_accounts_signed_up_when_the_column_is_added() {
    let path = old("signed-up", "CREATE TABLE accounts (id TEXT PRIMARY KEY, page_id TEXT, moblin_key TEXT, sessions INTEGER NOT NULL, merchant_id TEXT, paypal_tracking_id TEXT, stripe_account_id TEXT, stripe_ready INTEGER NOT NULL DEFAULT 0, premium INTEGER NOT NULL DEFAULT 0, handle TEXT, display_name TEXT, display_name_key TEXT, banned INTEGER NOT NULL DEFAULT 0, verified INTEGER NOT NULL DEFAULT 0, auto_clips INTEGER NOT NULL DEFAULT 0);
             INSERT INTO accounts (id, page_id, moblin_key, sessions, handle) VALUES ('1', 'p', 'k', 0, 'erik');");
    let before = now();
    let signed_up = |database: &Database| {
        database
            .lock()
            .query_row("SELECT signed_up FROM accounts", [], |row| {
                row.get::<_, u64>(0)
            })
            .unwrap()
    };
    let first = signed_up(&Database::open(&path).unwrap());
    assert!((before..=now()).contains(&first));
    Connection::open(&path)
        .unwrap()
        .execute("UPDATE accounts SET signed_up = 5", [])
        .unwrap();
    assert_eq!(signed_up(&Database::open(&path).unwrap()), 5);
    remove(&path);
}

#[test]
fn old_accounts_are_unused_when_the_column_is_added() {
    let path = old("last-used", "CREATE TABLE accounts (id TEXT PRIMARY KEY, page_id TEXT, moblin_key TEXT, sessions INTEGER NOT NULL, merchant_id TEXT, paypal_tracking_id TEXT, stripe_account_id TEXT, stripe_ready INTEGER NOT NULL DEFAULT 0, premium INTEGER NOT NULL DEFAULT 0, handle TEXT, display_name TEXT, display_name_key TEXT, banned INTEGER NOT NULL DEFAULT 0, verified INTEGER NOT NULL DEFAULT 0, auto_clips INTEGER NOT NULL DEFAULT 0, signed_up INTEGER NOT NULL DEFAULT 0);
             CREATE TABLE devices (account TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL, last_seen INTEGER NOT NULL, PRIMARY KEY (account, id));
             INSERT INTO accounts (id, page_id, moblin_key, sessions, handle, signed_up) VALUES ('1', 'p', 'k', 0, 'erik', 7);
             INSERT INTO devices (account, id, name, last_seen) VALUES ('1', 'a', 'Moblin 1', 9);");
    let last_used: u64 = Database::open(&path)
        .unwrap()
        .lock()
        .query_row("SELECT last_used FROM accounts", [], |row| row.get(0))
        .unwrap();
    assert_eq!(last_used, 0);
    remove(&path);
}

#[test]
fn accounts_get_the_display_name_key_column() {
    let path = old("display-name-key", "CREATE TABLE accounts (id TEXT PRIMARY KEY, page_id TEXT, moblin_key TEXT, sessions INTEGER NOT NULL, merchant_id TEXT, paypal_tracking_id TEXT, stripe_account_id TEXT, stripe_ready INTEGER NOT NULL DEFAULT 0, premium INTEGER NOT NULL DEFAULT 0, handle TEXT, display_name TEXT);
             INSERT INTO accounts (id, page_id, moblin_key, sessions, handle, display_name) VALUES ('1', 'p', 'k', 0, 'erik', 'Åsa The WANDERER');
             INSERT INTO accounts (id, page_id, moblin_key, sessions, handle) VALUES ('2', 'q', 'l', 0, 'other');");
    for _ in 0..2 {
        let database = Database::open(&path).unwrap();
        let connection = database.lock();
        let keys: Vec<Option<String>> = connection
            .prepare("SELECT display_name_key FROM accounts ORDER BY id")
            .unwrap()
            .query_map([], |row| row.get(0))
            .unwrap()
            .collect::<rusqlite::Result<_>>()
            .unwrap();
        assert_eq!(keys, [Some("åsa the wanderer".to_string()), None]);
    }
    remove(&path);
}

#[test]
fn accounts_get_the_handle_column() {
    let path = old("handle", "CREATE TABLE accounts (id TEXT PRIMARY KEY, page_id TEXT, moblin_key TEXT, sessions INTEGER NOT NULL, merchant_id TEXT, paypal_tracking_id TEXT, stripe_account_id TEXT, stripe_ready INTEGER NOT NULL DEFAULT 0, premium INTEGER NOT NULL DEFAULT 0);
             INSERT INTO accounts (id, page_id, moblin_key, sessions) VALUES ('1', 'p', 'k', 0);
             INSERT INTO accounts (id, page_id, moblin_key, sessions) VALUES ('2', 'q', 'l', 0);");
    for _ in 0..2 {
        let database = Database::open(&path).unwrap();
        let handles: Vec<String> = database
            .lock()
            .prepare("SELECT handle FROM accounts ORDER BY id")
            .unwrap()
            .query_map([], |row| row.get(0))
            .unwrap()
            .collect::<rusqlite::Result<_>>()
            .unwrap();
        assert_eq!(handles, ["streamer2", "streamer3"]);
    }
    remove(&path);
}

#[test]
fn accounts_without_a_name_are_named_after_their_login_or_close_to_it() {
    let path = old("handles-given", "CREATE TABLE accounts (id TEXT PRIMARY KEY, page_id TEXT, moblin_key TEXT, sessions INTEGER NOT NULL, merchant_id TEXT, paypal_tracking_id TEXT, stripe_account_id TEXT, stripe_ready INTEGER NOT NULL DEFAULT 0, premium INTEGER NOT NULL DEFAULT 0);
             CREATE TABLE identities (platform TEXT NOT NULL, user_id TEXT NOT NULL, account TEXT NOT NULL, login TEXT NOT NULL, name TEXT NOT NULL, avatar TEXT, PRIMARY KEY (platform, user_id));
             INSERT INTO accounts (id, page_id, moblin_key, sessions) VALUES
                 ('1', 'p1', 'k1', 0), ('2', 'p2', 'k2', 0), ('3', 'p3', 'k3', 0),
                 ('4', 'p4', 'k4', 0), ('5', 'p5', 'k5', 0), ('6', 'p6', 'k6', 0),
                 ('7', 'p7', 'k7', 0);
             INSERT INTO identities (platform, user_id, account, login, name) VALUES
                 ('kick', 'a', '1', 'erik', 'Erik'),
                 ('twitch', 'b', '2', 'erik', 'Erik'),
                 ('kick', 'c', '2', 'erik_kick', 'Erik'),
                 ('kick', 'd', '3', 'kicker', 'Kicker'),
                 ('twitch', 'e', '3', 'Streamer_3', 'Streamer'),
                 ('twitch', 'f', '4', 'admin', 'Admin'),
                 ('twitch', 'g', '5', '', 'Renamed'),
                 ('kick', 'h', '6', 'with-dash', 'Dash');");
    let handles = |database: &Database| -> Vec<String> {
        database
            .lock()
            .prepare("SELECT handle FROM accounts ORDER BY id")
            .unwrap()
            .query_map([], |row| row.get(0))
            .unwrap()
            .collect::<rusqlite::Result<_>>()
            .unwrap()
    };
    let database = Database::open(&path).unwrap();
    assert_eq!(
        handles(&database),
        [
            "erik2",
            "erik",
            "streamer_3",
            "admin2",
            "streamer2",
            "with_dash",
            "streamer3"
        ]
    );
    database
        .lock()
        .execute("UPDATE accounts SET handle = 'traveler' WHERE id = '1'", [])
        .unwrap();
    database
        .lock()
        .execute("UPDATE accounts SET handle = NULL WHERE id = '6'", [])
        .unwrap();
    drop(database);
    let database = Database::open(&path).unwrap();
    assert_eq!(
        handles(&database),
        [
            "traveler",
            "erik",
            "streamer_3",
            "admin2",
            "streamer2",
            "with_dash",
            "streamer3"
        ]
    );
    remove(&path);
}

#[test]
fn place_links_get_their_own_objects() {
    let path = temporary_path("place-links");
    Connection::open(&path)
        .unwrap()
        .execute_batch(
            r#"CREATE TABLE places (id TEXT PRIMARY KEY, page TEXT NOT NULL, latitude REAL NOT NULL, longitude REAL NOT NULL, name TEXT NOT NULL, date TEXT, text TEXT, links TEXT NOT NULL);
               INSERT INTO places VALUES ('1', 'p', 0, 0, 'Old', NULL, NULL, '["https://example.com/a.jpg","https://youtu.be/dQw4w9WgXcQ"]');
               INSERT INTO places VALUES ('2', 'p', 0, 0, 'None', NULL, NULL, '[]');
               INSERT INTO places VALUES ('3', 'p', 0, 0, 'New', NULL, NULL, '[{"url":"https://example.com","description":"The \"ferry\""}]');"#,
        )
        .unwrap();
    for _ in 0..2 {
        let database = Database::open(&path).unwrap();
        let links: Vec<String> = query_all(
            &database.lock(),
            "SELECT links FROM places ORDER BY id",
            [],
            |row| row.get(0),
            "read links",
        );
        assert_eq!(
            links,
            [
                r#"[{"url":"https://example.com/a.jpg"},{"url":"https://youtu.be/dQw4w9WgXcQ"}]"#,
                "[]",
                r#"[{"url":"https://example.com","description":"The \"ferry\""}]"#,
            ]
        );
    }
    remove(&path);
}

#[test]
fn places_get_their_first_linked_image_as_their_picture() {
    let path = old(
        "place-pictures",
        r#"CREATE TABLE places (id TEXT PRIMARY KEY, page TEXT NOT NULL, latitude REAL NOT NULL, longitude REAL NOT NULL, name TEXT NOT NULL, date TEXT, text TEXT, links TEXT NOT NULL);
               INSERT INTO places VALUES ('1', 'p', 0, 0, 'Old', NULL, NULL, '["https://youtu.be/dQw4w9WgXcQ","https://example.com/a.jpg"]');
               INSERT INTO places VALUES ('2', 'p', 0, 0, 'None', NULL, NULL, '[{"url":"https://example.com"}]');
               INSERT INTO places VALUES ('3', 'p', 0, 0, 'New', NULL, NULL, '[{"url":"https://example.com/b.png"},{"url":"https://example.com/c.png"}]');"#,
    );
    let pictures = || -> Vec<Option<String>> {
        query_all(
            &Database::open(&path).unwrap().lock(),
            "SELECT picture FROM places ORDER BY id",
            [],
            |row| row.get(0),
            "read pictures",
        )
    };
    assert_eq!(
        pictures(),
        [
            Some("https://example.com/a.jpg".to_string()),
            None,
            Some("https://example.com/b.png".to_string()),
        ]
    );
    Connection::open(&path)
        .unwrap()
        .execute_batch("UPDATE places SET picture = NULL WHERE id = '3'")
        .unwrap();
    assert_eq!(
        pictures(),
        [Some("https://example.com/a.jpg".to_string()), None, None]
    );
    remove(&path);
}

#[test]
fn places_get_a_last_day() {
    let path = old("place-end-dates", "CREATE TABLE places (id TEXT PRIMARY KEY, page TEXT NOT NULL, latitude REAL NOT NULL, longitude REAL NOT NULL, name TEXT NOT NULL, date TEXT, text TEXT, links TEXT NOT NULL, cell INTEGER, picture TEXT);
             INSERT INTO places VALUES ('1', 'p', 0, 0, 'Old', '2025-06-01', NULL, '[]', 0, NULL);");
    let days = || -> Vec<(Option<String>, Option<String>)> {
        query_all(
            &Database::open(&path).unwrap().lock(),
            "SELECT date, end_date FROM places",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
            "read days",
        )
    };
    assert_eq!(days(), [(Some("2025-06-01".to_string()), None)]);
    Connection::open(&path)
        .unwrap()
        .execute_batch("UPDATE places SET end_date = '2025-06-03'")
        .unwrap();
    assert_eq!(
        days(),
        [(
            Some("2025-06-01".to_string()),
            Some("2025-06-03".to_string())
        )]
    );
    remove(&path);
}

#[test]
fn places_get_when_their_days_start_and_end_where_they_are() {
    let path = old("place-spans", "CREATE TABLE places (id TEXT PRIMARY KEY, page TEXT NOT NULL, latitude REAL NOT NULL, longitude REAL NOT NULL, name TEXT NOT NULL, date TEXT, text TEXT, links TEXT NOT NULL, cell INTEGER, picture TEXT, end_date TEXT);
             INSERT INTO places VALUES ('1', 'p', 59.33, 18.07, 'Days', '2025-06-01', NULL, '[]', 0, NULL, '2025-06-03');
             INSERT INTO places VALUES ('2', 'p', 35.68, 139.69, 'Day', '2025-06-01', NULL, '[]', 0, NULL, NULL);
             INSERT INTO places VALUES ('3', 'p', 59.33, 18.07, 'Undated', NULL, NULL, '[]', 0, NULL, NULL);");
    for _ in 0..2 {
        let spans: Vec<(Option<i64>, Option<i64>)> = query_all(
            &Database::open(&path).unwrap().lock(),
            "SELECT starts_at, ends_at FROM places ORDER BY id",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
            "read spans",
        );
        assert_eq!(
            spans,
            [
                (Some(1_748_728_800), Some(1_748_988_000)),
                (Some(1_748_703_600), Some(1_748_790_000)),
                (None, None)
            ]
        );
    }
    remove(&path);
}

#[test]
fn places_get_no_spots() {
    let path = old("place-spots", "CREATE TABLE places (id TEXT PRIMARY KEY, page TEXT NOT NULL, latitude REAL NOT NULL, longitude REAL NOT NULL, name TEXT NOT NULL, date TEXT, text TEXT, links TEXT NOT NULL, cell INTEGER, picture TEXT, end_date TEXT, verified INTEGER NOT NULL DEFAULT 0);
             INSERT INTO places VALUES ('1', 'p', 0, 0, 'Old', NULL, NULL, '[]', 0, NULL, NULL, 0);");
    let spots = || -> Vec<String> {
        query_all(
            &Database::open(&path).unwrap().lock(),
            "SELECT spots FROM places",
            [],
            |row| row.get(0),
            "read spots",
        )
    };
    assert_eq!(spots(), ["[]"]);
    Connection::open(&path)
        .unwrap()
        .execute_batch("UPDATE places SET spots = '[{}]'")
        .unwrap();
    assert_eq!(spots(), ["[{}]"]);
    remove(&path);
}

#[test]
fn places_get_the_day_they_were_updated_in_the_order_they_were_added() {
    let path = old("place-updated", "CREATE TABLE places (id TEXT PRIMARY KEY, page TEXT NOT NULL, latitude REAL NOT NULL, longitude REAL NOT NULL, name TEXT NOT NULL, date TEXT, text TEXT, links TEXT NOT NULL, cell INTEGER, picture TEXT, end_date TEXT, verified INTEGER NOT NULL DEFAULT 0, spots TEXT NOT NULL DEFAULT '[]');
             INSERT INTO places (id, page, latitude, longitude, name, links) VALUES ('c', 'p', 0, 0, 'First', '[]'), ('a', 'p', 0, 0, 'Second', '[]'), ('b', 'q', 0, 0, 'Third', '[]');
             DELETE FROM places WHERE id = 'a';");
    let before = now();
    let updated = || -> Vec<(String, u64)> {
        query_all(
            &Database::open(&path).unwrap().lock(),
            "SELECT id, updated_at FROM places ORDER BY rowid",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
            "read places",
        )
    };
    let first = updated();
    let after = now();
    assert_eq!(first[0].0, "c");
    assert_eq!(first[1].0, "b");
    assert!((before..=after).contains(&first[1].1));
    assert_eq!(first[0].1, first[1].1 - 2);
    assert_eq!(updated(), first);
    remove(&path);
}

#[test]
fn places_and_their_tags_get_their_cells() {
    let path = old("place-cells", "CREATE TABLE places (id TEXT PRIMARY KEY, page TEXT NOT NULL, latitude REAL NOT NULL, longitude REAL NOT NULL, name TEXT NOT NULL, date TEXT, text TEXT, links TEXT NOT NULL, x REAL, y REAL);
             CREATE INDEX places_x_y ON places (x, y);
             CREATE TABLE place_tags (place TEXT NOT NULL, tag TEXT NOT NULL, position INTEGER NOT NULL, PRIMARY KEY (place, tag));
             CREATE INDEX place_tags_tag ON place_tags (tag);
             INSERT INTO places VALUES ('1', 'p', 0, 0, 'Null Island', NULL, NULL, '[]', 0.5, 0.5);
             INSERT INTO places VALUES ('2', 'p', 0, 90, 'East', NULL, NULL, '[]', 0.75, 0.5);
             INSERT INTO place_tags VALUES ('2', 'sea', 0);");
    for _ in 0..2 {
        let database = Database::open(&path).unwrap();
        let cells: Vec<i64> = query_all(
            &database.lock(),
            "SELECT cell FROM places UNION ALL SELECT cell FROM place_tags ORDER BY cell",
            [],
            |row| row.get(0),
            "read cells",
        );
        assert_eq!(cells, [824633720832, 893353197568, 893353197568]);
        let columns: Vec<String> = query_all(
            &database.read(),
            "SELECT name FROM pragma_table_info('places') WHERE name IN ('x', 'y')",
            [],
            |row| row.get(0),
            "read columns",
        );
        assert!(columns.is_empty());
        let counts: Vec<(String, u32)> = query_all(
            &database.read(),
            "SELECT tag, count FROM tag_counts",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
            "read tag counts",
        );
        assert_eq!(counts, [("sea".to_string(), 1)]);
    }
    remove(&path);
}

#[test]
fn old_places_stay_public_and_only_tags_on_the_map_are_counted() {
    let path = old("public-places", "CREATE TABLE places (id TEXT PRIMARY KEY, page TEXT NOT NULL, latitude REAL NOT NULL, longitude REAL NOT NULL, name TEXT NOT NULL, date TEXT, text TEXT, links TEXT NOT NULL, cell INTEGER);
             CREATE TABLE place_tags (place TEXT NOT NULL, tag TEXT NOT NULL, position INTEGER NOT NULL, cell INTEGER, PRIMARY KEY (place, tag));
             CREATE TABLE tag_counts (tag TEXT PRIMARY KEY, count INTEGER NOT NULL) WITHOUT ROWID;
             CREATE TRIGGER place_tags_added AFTER INSERT ON place_tags BEGIN
                 INSERT INTO tag_counts (tag, count) VALUES (new.tag, 1)
                 ON CONFLICT (tag) DO UPDATE SET count = count + 1;
             END;
             CREATE TRIGGER place_tags_removed AFTER DELETE ON place_tags BEGIN
                 UPDATE tag_counts SET count = count - 1 WHERE tag = old.tag;
                 DELETE FROM tag_counts WHERE tag = old.tag AND count < 1;
             END;
             INSERT INTO places VALUES ('1', 'p', 0, 0, 'Seen', NULL, NULL, '[]', 5);
             INSERT INTO places VALUES ('2', 'q', 0, 0, 'Banned', NULL, NULL, '[]', -1);
             INSERT INTO place_tags VALUES ('1', 'sea', 0, 5);
             INSERT INTO place_tags VALUES ('2', 'sea', 0, -1);
             INSERT INTO place_tags VALUES ('2', 'gone', 1, -1);");
    for _ in 0..2 {
        let database = Database::open(&path).unwrap();
        let public: Vec<bool> = query_all(
            &database.read(),
            "SELECT public FROM places",
            [],
            |row| row.get(0),
            "read places",
        );
        assert_eq!(public, [true, true]);
        let counts = || -> Vec<(String, u32)> {
            query_all(
                &database.lock(),
                "SELECT tag, count FROM tag_counts",
                [],
                |row| Ok((row.get(0)?, row.get(1)?)),
                "read tag counts",
            )
        };
        assert_eq!(counts(), [("sea".to_string(), 1)]);
        database
            .lock()
            .execute("UPDATE place_tags SET cell = 7 WHERE place = '2'", [])
            .unwrap();
        assert_eq!(counts(), [("gone".to_string(), 1), ("sea".to_string(), 2)]);
        database
            .lock()
            .execute("UPDATE place_tags SET cell = 8 WHERE place = '2'", [])
            .unwrap();
        assert_eq!(counts().len(), 2);
        database
            .lock()
            .execute("UPDATE place_tags SET cell = -1 WHERE place = '2'", [])
            .unwrap();
        assert_eq!(counts(), [("sea".to_string(), 1)]);
        database
            .lock()
            .execute_batch(
                "INSERT INTO place_tags VALUES ('3', 'draft', 0, -1);
                 DELETE FROM place_tags WHERE place = '3';",
            )
            .unwrap();
        assert_eq!(counts(), [("sea".to_string(), 1)]);
    }
    remove(&path);
}

#[test]
fn assistants_get_the_secrets_and_ai_apps_columns() {
    let path = old("secrets", "CREATE TABLE twitch_assistants (broadcaster TEXT NOT NULL, assistant TEXT NOT NULL, login TEXT NOT NULL, name TEXT NOT NULL, preview INTEGER NOT NULL DEFAULT 0, go_live INTEGER NOT NULL DEFAULT 0, edit_tips INTEGER NOT NULL DEFAULT 0, remote_control INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (broadcaster, assistant));
             CREATE TABLE kick_assistants (broadcaster TEXT NOT NULL, assistant TEXT NOT NULL, login TEXT NOT NULL, name TEXT NOT NULL, preview INTEGER NOT NULL DEFAULT 0, go_live INTEGER NOT NULL DEFAULT 0, edit_tips INTEGER NOT NULL DEFAULT 0, remote_control INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (broadcaster, assistant));
             INSERT INTO twitch_assistants (broadcaster, assistant, login, name) VALUES ('1', '2', 'bob', 'Bob');
             INSERT INTO kick_assistants (broadcaster, assistant, login, name) VALUES ('1', '2', 'bob', 'Bob');");
    for _ in 0..2 {
        let database = Database::open(&path).unwrap();
        for table in ["twitch_assistants", "kick_assistants"] {
            let rights: (bool, bool) = database
                .lock()
                .query_row(
                    &format!("SELECT secrets, ai_apps FROM {table} WHERE assistant = '2'"),
                    [],
                    |row| Ok((row.get(0)?, row.get(1)?)),
                )
                .unwrap();
            assert_eq!(rights, (false, false));
        }
    }
    remove(&path);
}

#[test]
fn apps_get_the_preview_secrets_and_moderate_columns() {
    let path = old("app-preview", "CREATE TABLE app_grants (id TEXT PRIMARY KEY, account TEXT NOT NULL, sessions INTEGER NOT NULL, name TEXT NOT NULL, address TEXT, control INTEGER NOT NULL, edit INTEGER NOT NULL, go_live INTEGER NOT NULL, token INTEGER NOT NULL, created_at INTEGER NOT NULL, last_used INTEGER, client TEXT, secret TEXT NOT NULL, previous TEXT, rotated_at INTEGER NOT NULL DEFAULT 0);
             INSERT INTO app_grants (id, account, sessions, name, control, edit, go_live, token, created_at, secret) VALUES ('a', '1', 0, 'Test', 2, 1, 1, 1, 0, 's');");
    for _ in 0..2 {
        let database = Database::open(&path).unwrap();
        let permissions: (bool, bool, bool) = database
            .lock()
            .query_row(
                "SELECT preview, secrets, moderate FROM app_grants WHERE id = 'a'",
                [],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .unwrap();
        assert_eq!(permissions, (false, false, false));
    }
    remove(&path);
}

#[test]
fn the_old_tool_call_counters_are_removed() {
    let path = old("tool-calls", "CREATE TABLE counters (name TEXT NOT NULL, day TEXT NOT NULL, value INTEGER NOT NULL, PRIMARY KEY (name, day));
             INSERT INTO counters VALUES ('toolCalls', '2026-12-01', 3), ('toolCallsFailed:offline', '2026-12-01', 2), ('tipOrders', '2026-12-01', 1);");
    let database = Database::open(&path).unwrap();
    let names: Vec<String> = database
        .lock()
        .prepare("SELECT name FROM counters")
        .unwrap()
        .query_map([], |row| row.get(0))
        .unwrap()
        .collect::<rusqlite::Result<_>>()
        .unwrap();
    assert_eq!(names, ["tipOrders"]);
    drop(database);
    remove(&path);
}

#[test]
fn assistants_keep_who_may_edit_the_settings() {
    let path = old("edit-settings", "CREATE TABLE twitch_assistants (broadcaster TEXT NOT NULL, assistant TEXT NOT NULL, login TEXT NOT NULL, name TEXT NOT NULL, preview INTEGER NOT NULL DEFAULT 0, go_live INTEGER NOT NULL DEFAULT 0, edit_tips INTEGER NOT NULL DEFAULT 0, remote_control INTEGER NOT NULL DEFAULT 0, secrets INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (broadcaster, assistant));
             CREATE TABLE kick_assistants (broadcaster TEXT NOT NULL, assistant TEXT NOT NULL, login TEXT NOT NULL, name TEXT NOT NULL, preview INTEGER NOT NULL DEFAULT 0, go_live INTEGER NOT NULL DEFAULT 0, edit_tips INTEGER NOT NULL DEFAULT 0, remote_control INTEGER NOT NULL DEFAULT 0, secrets INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (broadcaster, assistant));
             INSERT INTO twitch_assistants (broadcaster, assistant, login, name, edit_tips) VALUES ('1', '2', 'bob', 'Bob', 1), ('1', '3', 'eve', 'Eve', 0);
             INSERT INTO kick_assistants (broadcaster, assistant, login, name, edit_tips) VALUES ('1', '2', 'bob', 'Bob', 1), ('1', '3', 'eve', 'Eve', 0);");
    for _ in 0..2 {
        let database = Database::open(&path).unwrap();
        for table in ["twitch_assistants", "kick_assistants"] {
            let editors: Vec<bool> = database
                .lock()
                .prepare(&format!(
                    "SELECT edit_settings FROM {table} ORDER BY assistant"
                ))
                .unwrap()
                .query_map([], |row| row.get(0))
                .unwrap()
                .collect::<rusqlite::Result<_>>()
                .unwrap();
            assert_eq!(editors, [true, false]);
        }
    }
    remove(&path);
}

impl Database {
    pub fn temporary() -> Arc<Self> {
        static FOLDER: OnceLock<PathBuf> = OnceLock::new();
        let folder = FOLDER.get_or_init(|| {
            let folder = std::env::temp_dir().join("moblin-cloud-tests");
            let _ = std::fs::remove_dir_all(&folder);
            std::fs::create_dir_all(&folder).unwrap();
            folder
        });
        Self::open(&folder.join(format!("{}.sqlite", uuid::Uuid::new_v4()))).unwrap()
    }
}

#[test]
fn added_clips_get_the_link_they_were_added_as() {
    let path = temporary_path("place-auto-clips");
    let long = "a".repeat(120);
    Connection::open(&path)
        .unwrap()
        .execute_batch(&format!(
            r#"CREATE TABLE places (id TEXT PRIMARY KEY, page TEXT NOT NULL, latitude REAL NOT NULL, longitude REAL NOT NULL, name TEXT NOT NULL, date TEXT, text TEXT, links TEXT NOT NULL, cell INTEGER, picture TEXT, end_date TEXT, verified INTEGER NOT NULL DEFAULT 0, spots TEXT NOT NULL DEFAULT '[]');
               CREATE TABLE place_auto_clips (place TEXT NOT NULL, slug TEXT NOT NULL, thumbnail TEXT, PRIMARY KEY (place, slug));
               INSERT INTO places VALUES ('1', 'p', 0, 0, 'Old', NULL, NULL, '[{{"url":"https://clips.twitch.tv/Long","description":"{long}"}},{{"url":"https://clips.twitch.tv/Spot","spot":0}},{{"url":"https://example.com"}}]', 0, NULL, NULL, 0, '[{{"latitude":0,"longitude":0}}]');
               INSERT INTO place_auto_clips VALUES ('1', 'Long', NULL), ('1', 'Spot', NULL), ('1', 'Gone', NULL);"#
        ))
        .unwrap();
    for _ in 0..2 {
        let database = Database::open(&path).unwrap();
        let clips: Vec<(String, Option<String>, bool)> = query_all(
            &database.lock(),
            "SELECT slug, description, removed FROM place_auto_clips ORDER BY slug",
            [],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            "read clips",
        );
        assert_eq!(
            clips,
            [
                ("Gone".to_string(), None, true),
                ("Long".to_string(), Some("a".repeat(100)), false),
                ("Spot".to_string(), None, true),
            ]
        );
        let links: String = database
            .lock()
            .query_row("SELECT links FROM places", [], |row| row.get(0))
            .unwrap();
        assert_eq!(
            links,
            format!(
                r#"[{{"url":"https://clips.twitch.tv/Long","description":"{}"}},{{"url":"https://clips.twitch.tv/Spot","spot":0}},{{"url":"https://example.com"}}]"#,
                "a".repeat(100)
            )
        );
    }
    remove(&path);
}

#[test]
fn the_places_that_may_lack_pictures_are_queued_once() {
    let path = temporary_path("unpictured-places");
    {
        let database = Database::open(&path).unwrap();
        database
            .lock()
            .execute_batch(
                r#"INSERT INTO places (id, page, latitude, longitude, name, links, picture, spots) VALUES
                       ('clip', 'p', 0, 0, 'A', '[{"url":"https://clips.twitch.tv/A"}]', NULL, '[]'),
                       ('spot', 'p', 0, 0, 'B', '[{"url":"https://clips.twitch.tv/A","spot":0}]', 'https://a.b/c.jpg', '[{"latitude":0,"longitude":0}]'),
                       ('pictured', 'p', 0, 0, 'C', '[{"url":"https://clips.twitch.tv/A"}]', 'https://a.b/c.jpg', '[]'),
                       ('unlinked', 'p', 0, 0, 'D', '[]', NULL, '[]'),
                       ('removed', 'p', 0, 0, 'E', '[{"url":"https://clips.twitch.tv/A"}]', NULL, '[]');
                   INSERT INTO place_auto_clips (place, slug) VALUES ('removed', 'A');
                   DROP TABLE unpictured_places;"#,
            )
            .unwrap();
    }
    let queued = |database: &Database| -> Vec<String> {
        query_all(
            &database.lock(),
            "SELECT place FROM unpictured_places ORDER BY place",
            [],
            |row| row.get(0),
            "read the queue",
        )
    };
    {
        let database = Database::open(&path).unwrap();
        assert_eq!(queued(&database), ["clip", "spot"]);
        database
            .lock()
            .execute("DELETE FROM unpictured_places", [])
            .unwrap();
    }
    let database = Database::open(&path).unwrap();
    assert!(queued(&database).is_empty());
    drop(database);
    remove(&path);
}
