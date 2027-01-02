use super::*;
use crate::pages::{Pages, Tips};
use crate::places::{NewPlace, Places, SavedClip};

struct Setup {
    backups: Backups,
    places: Places,
    pages: Pages,
}

const MAY: Allowed = Allowed {
    premium: true,
    payable: true,
};

fn setup() -> Setup {
    let database = Database::temporary();
    Setup {
        backups: Backups::new(database.clone()),
        places: Places::new(database.clone()),
        pages: Pages::new(database, None),
    }
}

fn place(name: &str) -> NewPlace {
    NewPlace {
        latitude: 59.33,
        longitude: 18.07,
        name: name.to_string(),
        date: Some("2024-06-01".to_string()),
        ..NewPlace::default()
    }
}

fn tips(amount: u32) -> Settings {
    Settings {
        tips: Some(Feature::on(Tips {
            amounts: vec![amount],
        })),
        message: Some("Hi".to_string()),
        ..Settings::default()
    }
}

fn names(backup: &Backup) -> Vec<&str> {
    backup
        .places
        .iter()
        .map(|place| place.details.name.as_str())
        .collect()
}

impl Backups {
    pub fn current(&self, page: &str) -> Result<Backup, BackupError> {
        current(&self.database.read(), page)
    }

    pub fn save(&self, page: &str) -> Summary {
        take(&self.database.lock(), page, Cause::Streamer)
            .unwrap()
            .unwrap()
    }

    fn keep(&self, page: &str, backup: &Backup) -> String {
        let id = Uuid::new_v4().to_string();
        self.database
            .lock()
            .execute(
                "INSERT INTO backups (id, page, at, cause, places, hash, data)
                 VALUES (?1, ?2, ?3, 'streamer', ?4, ?5, ?6)",
                params![
                    id,
                    page,
                    now(),
                    backup.places.len(),
                    hash(backup),
                    packed(backup)
                ],
            )
            .unwrap();
        id
    }

    fn get(&self, page: &str, id: &str) -> Backup {
        let data: Vec<u8> = self
            .database
            .read()
            .query_row(
                "SELECT data FROM backups WHERE page = ?1 AND id = ?2",
                [page, id],
                |row| row.get(0),
            )
            .unwrap();
        unpacked(&data).unwrap()
    }
}

impl Setup {
    fn now(&self) -> Backup {
        self.backups.current("page").unwrap()
    }

    fn causes(&self) -> Vec<Cause> {
        self.backups
            .list("page")
            .into_iter()
            .map(|backup| backup.cause)
            .collect()
    }

    fn age(&self, seconds: u64) {
        self.backups
            .database
            .lock()
            .execute("UPDATE backups SET at = at - ?1", [seconds])
            .unwrap();
    }
}

#[test]
fn a_backup_restores_the_places_and_settings_as_they_were() {
    let setup = setup();
    let oslo = setup
        .places
        .create(
            "page",
            NewPlace {
                tags: vec!["norway".to_string(), "rain".to_string()],
                text: Some("Rainy".to_string()),
                ..place("Oslo")
            },
            true,
        )
        .unwrap();
    let bergen = setup.places.add("page", place("Bergen")).unwrap();
    let kept = setup.places.add("page", place("Kept")).unwrap();
    setup.pages.set("page", tips(250)).unwrap();
    let other = setup.places.add("other", place("Turku")).unwrap();
    let saved = setup.backups.save("page");
    assert_eq!((saved.cause, saved.places), (Cause::Streamer, 3));
    let before = setup.now();
    assert_eq!(setup.places.tags("").len(), 2);

    setup.places.remove("page", &oslo.id).unwrap();
    setup
        .places
        .update(
            "page",
            &bergen.id,
            NewPlace {
                latitude: 60.39,
                text: Some("Wet".to_string()),
                ..place("Bergen")
            },
        )
        .unwrap();
    setup.places.add("page", place("Added since")).unwrap();
    setup.pages.set("page", tips(500)).unwrap();
    assert_eq!(setup.places.tags("").len(), 0);

    assert_eq!(
        setup.backups.changes("other", &saved.id, MAY),
        Err(BackupError::Unknown)
    );
    assert_eq!(
        setup.backups.restore("other", &saved.id, MAY),
        Err(BackupError::Unknown)
    );
    let changes = setup.backups.changes("page", &saved.id, MAY).unwrap();
    assert_eq!(
        changes,
        Changes {
            added: Names {
                count: 1,
                names: vec!["Oslo".to_string()]
            },
            removed: Names {
                count: 1,
                names: vec!["Added since".to_string()]
            },
            changed_count: 1,
            changed: vec![Changed {
                name: "Bergen".to_string(),
                fields: vec!["position", "text"]
            }],
            settings: vec!["tips".to_string()],
        }
    );
    setup.backups.restore("page", &saved.id, MAY).unwrap();
    let after = setup.now();
    assert!(after.same(&before));
    assert_eq!(names(&after), ["Oslo", "Bergen", "Kept"]);
    assert_eq!(after.places[0].id, oslo.id);
    assert!(after.places[0].public);
    assert_eq!(after.places[2].id, kept.id);
    assert_eq!(setup.places.tags("").len(), 2);
    assert!(setup.places.any("page"));
    assert_eq!(setup.pages.get("page"), tips(250));
    assert_eq!(
        setup.backups.current("other").unwrap().places[0].id,
        other.id
    );

    assert_eq!(setup.causes(), [Cause::Streamer]);
    assert_eq!(
        setup.backups.changes("page", &saved.id, MAY).unwrap(),
        Changes::default()
    );
    setup.backups.restore("page", &saved.id, MAY).unwrap();
    assert!(setup.now().same(&before));
    assert_eq!(setup.causes(), [Cause::Streamer]);
}

#[test]
fn a_backup_restores_what_a_save_would_refuse_today() {
    let setup = setup();
    let undated = setup
        .places
        .shown(
            "page",
            NewPlace {
                date: None,
                ..place("Undated")
            },
        )
        .unwrap();
    setup
        .backups
        .database
        .lock()
        .execute(
            "UPDATE places SET picture = 'http://example.com/old' WHERE id = ?1",
            [&undated.id],
        )
        .unwrap();
    let backup = setup.now();
    assert!(backup.places[0].public);
    let saved = setup.backups.save("page");
    setup.places.remove("page", &undated.id).unwrap();
    setup.backups.restore("page", &saved.id, MAY).unwrap();
    assert!(setup.now().same(&backup));
    assert!(setup.places.any("page"));
}

#[test]
fn a_restored_place_remembers_its_added_clips() {
    let setup = setup();
    let place = setup.places.add("page", place("Oslo")).unwrap();
    setup
        .backups
        .database
        .lock()
        .execute(
            "INSERT INTO place_auto_clips (place, slug, thumbnail, description, removed)
             VALUES (?1, 'Clip', NULL, 'A clip', 1)",
            [&place.id],
        )
        .unwrap();
    let backup = setup.now();
    let clips = vec![SavedClip {
        slug: "Clip".to_string(),
        thumbnail: None,
        description: Some("A clip".to_string()),
        removed: true,
    }];
    assert_eq!(backup.places[0].clips, clips);
    let saved = setup.backups.save("page");
    setup.places.remove("page", &place.id).unwrap();
    setup.backups.restore("page", &saved.id, MAY).unwrap();
    assert_eq!(setup.now().places[0].clips, clips);
}

#[test]
fn a_backup_is_taken_before_a_change_once_a_day() {
    let setup = setup();
    setup.backups.before("page", Cause::Streamer);
    assert_eq!(setup.causes(), []);
    setup.places.add("page", place("First")).unwrap();
    setup.backups.before("page", Cause::Streamer);
    assert_eq!(setup.causes(), [Cause::Streamer]);
    setup.places.add("page", place("Second")).unwrap();
    setup.backups.before("page", Cause::Streamer);
    setup.backups.before("page", Cause::App);
    setup.age(24 * 60 * 60 - 5);
    setup.backups.before("page", Cause::App);
    assert_eq!(setup.causes(), [Cause::Streamer]);
    setup.age(5);
    setup.backups.before("page", Cause::App);
    assert_eq!(setup.causes(), [Cause::App, Cause::Streamer]);
    setup.age(24 * 60 * 60);
    setup.backups.before("page", Cause::Moblin);
    assert_eq!(setup.causes(), [Cause::App, Cause::Streamer]);
    setup.places.add("page", place("Third")).unwrap();
    setup.backups.before("page", Cause::Moblin);
    assert_eq!(setup.causes(), [Cause::Moblin, Cause::App, Cause::Streamer]);
    assert_eq!(
        setup
            .backups
            .list("page")
            .iter()
            .map(|backup| backup.places)
            .collect::<Vec<_>>(),
        [3, 2, 1]
    );
    assert_eq!(setup.backups.list("other"), []);
}

#[test]
fn a_backup_is_stored_compressed() {
    let setup = setup();
    for index in 0..200 {
        setup
            .places
            .add(
                "page",
                NewPlace {
                    text: Some("A long day of walking around the old town.".to_string()),
                    ..place(&format!("Place {index}"))
                },
            )
            .unwrap();
    }
    let saved = setup.backups.save("page");
    let stored: usize = setup
        .backups
        .database
        .lock()
        .query_row("SELECT length(data) FROM backups", [], |row| row.get(0))
        .unwrap();
    let backup = setup.backups.get("page", &saved.id);
    assert_eq!(backup.places.len(), 200);
    assert!(stored * 5 < serde_json::to_string(&backup).unwrap().len());
}

#[test]
fn the_3_latest_backups_are_kept_for_30_days_and_10_with_premium() {
    let setup = setup();
    let kept = |page: &str| -> Vec<usize> {
        setup
            .backups
            .list(page)
            .iter()
            .map(|backup| backup.places)
            .collect()
    };
    setup
        .backups
        .database
        .lock()
        .execute(
            "INSERT INTO accounts (id, page_id, sessions, premium) VALUES ('a', 'premium', 0, 1)",
            [],
        )
        .unwrap();
    for index in 0..12 {
        for page in ["page", "premium"] {
            if page == "premium" || index < 5 {
                setup
                    .places
                    .add(page, place(&format!("Place {index}")))
                    .unwrap();
                setup.backups.save(page);
            }
        }
        setup.age(60);
    }
    assert_eq!(kept("premium"), [12, 11, 10, 9, 8, 7, 6, 5, 4, 3]);
    setup
        .backups
        .database
        .lock()
        .execute("DELETE FROM backups WHERE page = 'premium'", [])
        .unwrap();
    assert_eq!(kept("page"), [5, 4, 3]);
    setup.age(30 * 24 * 60 * 60 - 570);
    setup.backups.prune();
    assert_eq!(setup.backups.list("page").len(), 2);
}

fn file(places: Vec<SavedPlace>, settings: Settings) -> Backup {
    Backup {
        version: 1,
        saved_at: 0,
        places,
        settings,
    }
}

#[test]
fn a_backup_from_a_newer_moblin_cloud_is_not_restored() {
    let setup = setup();
    setup.places.add("page", place("Kept")).unwrap();
    let newer = setup.backups.keep(
        "page",
        &Backup {
            version: 2,
            ..file(Vec::new(), Settings::default())
        },
    );
    assert_eq!(
        setup.backups.changes("page", &newer, MAY),
        Err(BackupError::Newer)
    );
    assert_eq!(
        setup.backups.restore("page", &newer, MAY),
        Err(BackupError::Newer)
    );
    assert_eq!(names(&setup.now()), ["Kept"]);
}

#[test]
fn a_restore_gives_no_premium_look_and_turns_nothing_paid_on_without_being_allowed() {
    let setup = setup();
    let off = Settings {
        tips: tips(250).tips.map(|tips| Feature {
            enabled: false,
            ..tips
        }),
        accent: Some("pink".to_string()),
        ..Settings::default()
    };
    setup.pages.set("page", off.clone()).unwrap();
    let fancy = Settings {
        accent: Some("#123456".to_string()),
        font: Some("pixel".to_string()),
        message: Some("Hello".to_string()),
        ..tips(500)
    };
    let may = |premium, payable| Allowed { premium, payable };
    let kept = setup.backups.keep("page", &file(Vec::new(), fancy.clone()));
    let changes = |allowed| {
        setup
            .backups
            .changes("page", &kept, allowed)
            .unwrap()
            .settings
    };
    assert_eq!(
        changes(may(true, true)),
        ["accent", "font", "message", "tips"]
    );
    assert_eq!(changes(may(false, true)), ["message", "tips"]);
    setup
        .backups
        .restore("page", &kept, may(false, false))
        .unwrap();
    let restored = setup.pages.get("page");
    assert_eq!(restored.accent.as_deref(), Some("pink"));
    assert_eq!(restored.font, None);
    assert_eq!(restored.message.as_deref(), Some("Hello"));
    assert_eq!(restored.tips(), None);
    assert_eq!(restored.tips.unwrap().value.amounts, [500]);
    setup
        .backups
        .restore("page", &kept, may(true, true))
        .unwrap();
    assert_eq!(setup.pages.get("page"), fancy);
}

#[test]
fn a_restore_never_changes_the_currency_of_what_is_turned_on() {
    let setup = setup();
    setup.pages.set("page", tips(250)).unwrap();
    let crowns = Settings {
        currency: Some("SEK".to_string()),
        ..tips(5000)
    };
    let kept = setup
        .backups
        .keep("page", &file(Vec::new(), crowns.clone()));
    assert_eq!(
        setup.backups.changes("page", &kept, MAY),
        Err(BackupError::Currency)
    );
    assert_eq!(
        setup.backups.restore("page", &kept, MAY),
        Err(BackupError::Currency)
    );
    assert_eq!(setup.pages.get("page"), tips(250));
    let dollars = setup.backups.keep("page", &file(Vec::new(), tips(500)));
    setup.backups.restore("page", &dollars, MAY).unwrap();
    assert_eq!(setup.pages.get("page"), tips(500));
    let off = Settings {
        tips: tips(500).tips.map(|tips| Feature {
            enabled: false,
            ..tips
        }),
        ..Settings::default()
    };
    setup.pages.set("page", off).unwrap();
    setup.backups.restore("page", &kept, MAY).unwrap();
    assert_eq!(setup.pages.get("page"), crowns);
}
