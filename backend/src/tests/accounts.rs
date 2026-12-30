use super::*;
use crate::database;
use crate::places::{Days, NewPlace, Places, TileEntry, View};

fn sign_in(
    accounts: &Accounts,
    id: &str,
    name: &str,
    login: &str,
    page_id: &str,
    moblin_cloud_key: &str,
) -> Result<Account, AccountError> {
    accounts.signed_in(
        &Identity::twitch(id, name, login),
        id.to_string(),
        page_id.to_string(),
        moblin_cloud_key.to_string(),
    )
}

#[test]
fn page_ids_are_unique() {
    let accounts = Accounts::new(Database::temporary());
    sign_in(&accounts, "1", "Erik", "erik", "p", "k").unwrap();
    assert_eq!(
        sign_in(&accounts, "2", "Other", "other", "p", "l"),
        Err(AccountError::NotSaved)
    );
    assert_eq!(accounts.get("2"), None);
    assert_eq!(accounts.of_page("p").unwrap().id, "1");
}

#[test]
fn pages_are_kept() {
    let accounts = Accounts::new(Database::temporary());
    assert_eq!(accounts.get("1"), None);
    assert_eq!(
        sign_in(&accounts, "1", "Erik", "erik", "p", "k"),
        Ok(Account {
            id: "1".to_string(),
            identities: vec![Identity::twitch("1", "Erik", "erik")],
            page_id: "p".to_string(),
            moblin_cloud_key: "k".to_string(),
            handle: "erik".to_string(),
            signed_up: accounts.get("1").unwrap().signed_up,
            last_used: accounts.get("1").unwrap().signed_up,
            ..Account::default()
        })
    );
    assert!(accounts.get("1").unwrap().signed_up.abs_diff(now()) < 60);
    let account = accounts
        .signed_in(
            &Identity::twitch("1", "Eerimoq", "eerimoq"),
            "other".to_string(),
            "q".to_string(),
            "o".to_string(),
        )
        .unwrap();
    assert_eq!(account.id, "1");
    assert_eq!(account.page_id, "p");
    assert_eq!(account.moblin_cloud_key, "k");
    assert_eq!(accounts.get("1").unwrap().name(), "Eerimoq");
    assert_eq!(accounts.get("other"), None);
    assert_eq!(accounts.page_of_login(Platform::Twitch, "erik"), None);
    assert_eq!(
        accounts
            .page_of_login(Platform::Twitch, "eerimoq")
            .as_deref(),
        Some("p")
    );
}

#[test]
fn platforms_are_linked_and_unlinked() {
    let accounts = Accounts::new(Database::temporary());
    assert_eq!(
        accounts.link("1", &Identity::kick("7", "Erik", "erik")),
        Err(AccountError::Unknown)
    );
    sign_in(&accounts, "1", "Erik", "erik", "p", "k").unwrap();
    let other = accounts
        .signed_in(
            &Identity::kick("8", "Other", "other"),
            "random".to_string(),
            "q".to_string(),
            "l".to_string(),
        )
        .unwrap();
    assert_eq!(other.id, "random");
    assert_eq!(accounts.get("random").unwrap().name(), "Other");
    assert_eq!(
        accounts.link("1", &Identity::kick("8", "Other", "other")),
        Err(AccountError::IdentityTaken(Platform::Kick))
    );
    assert_eq!(
        accounts.link("random", &Identity::twitch("1", "Erik", "erik")),
        Err(AccountError::IdentityTaken(Platform::Twitch))
    );
    let account = accounts
        .link("1", &Identity::kick("7", "Kick Erik", "erik"))
        .unwrap();
    assert_eq!(
        account.identities,
        [
            Identity::twitch("1", "Erik", "erik"),
            Identity::kick("7", "Kick Erik", "erik")
        ]
    );
    assert_eq!(account.name(), "Erik");
    assert_eq!(
        accounts.page_of_login(Platform::Kick, "erik").as_deref(),
        Some("p")
    );
    assert_eq!(
        accounts.page_of_login(Platform::Twitch, "other").as_deref(),
        None
    );
    let account = accounts
        .signed_in(
            &Identity::kick("7", "Kick Erik", "kickerik"),
            "unused".to_string(),
            "r".to_string(),
            "m".to_string(),
        )
        .unwrap();
    assert_eq!(account.id, "1");
    assert_eq!(account.identities[1].login, "kickerik");
    assert_eq!(accounts.get("unused"), None);
    assert_eq!(
        accounts.unlink("1", Platform::Twitch).unwrap().identities,
        [Identity::kick("7", "Kick Erik", "kickerik")]
    );
    assert_eq!(accounts.get("1").unwrap().name(), "Kick Erik");
    assert_eq!(
        accounts.unlink("1", Platform::Twitch),
        Err(AccountError::UnknownIdentity)
    );
    assert_eq!(
        accounts.unlink("1", Platform::Kick),
        Err(AccountError::LastIdentity)
    );
    assert_eq!(accounts.page_of_login(Platform::Twitch, "erik"), None);
    let account = accounts
        .signed_in(
            &Identity::twitch("1", "Erik", "erik"),
            "fresh".to_string(),
            "s".to_string(),
            "n".to_string(),
        )
        .unwrap();
    assert_eq!(account.id, "fresh");
    assert_eq!(
        accounts.page_of_login(Platform::Twitch, "erik").as_deref(),
        Some("s")
    );
    assert_eq!(
        accounts.link("1", &Identity::twitch("1", "Erik", "erik")),
        Err(AccountError::IdentityTaken(Platform::Twitch))
    );
    let account = accounts
        .link("1", &Identity::kick("7", "Again", "kickerik"))
        .unwrap();
    assert_eq!(account.identities.len(), 1);
    assert_eq!(account.name(), "Again");
}

#[test]
fn assistants_are_kept_per_platform() {
    let accounts = Accounts::new(Database::temporary());
    let streamer = accounts
        .signed_in(
            &Identity::twitch("42", "Streamer", "streamer"),
            "s".to_string(),
            "p".to_string(),
            "k".to_string(),
        )
        .unwrap();
    sign_in(&accounts, "1", "Mod", "mod", "q", "l").unwrap();
    let assistant = Assistant {
        user_id: "1".to_string(),
        login: "mod".to_string(),
        name: "Mod".to_string(),
        avatar: None,
        preview: false,
        go_live: false,
        edit_settings: false,
        remote_control: Access::None,
        secrets: false,
        ai_apps: false,
        last_active: None,
        last_remote_control: None,
    };
    accounts
        .add_assistant(Platform::Twitch, "42", &assistant)
        .unwrap();
    assert_eq!(accounts.assisted(Platform::Twitch, "1")[0].page_id, "p");
    assert!(accounts.assists(Platform::Twitch, "1", "42"));
    assert!(!accounts.assists(Platform::Kick, "1", "42"));
    assert!(accounts.assisted(Platform::Kick, "1").is_empty());
    assert_eq!(accounts.assistants(Platform::Twitch, "42"), [assistant]);
    assert!(accounts.assistants(Platform::Kick, "42").is_empty());
    assert_eq!(
        accounts.remove_assistant(Platform::Kick, "42", "1"),
        Err(AccountError::UnknownAssistant)
    );
    accounts
        .link("s", &Identity::kick("9", "Streamer", "streamer"))
        .unwrap();
    accounts.unlink("s", Platform::Twitch).unwrap();
    assert!(accounts.assisted(Platform::Twitch, "1").is_empty());
    assert_eq!(accounts.get(&streamer.id).unwrap().identities.len(), 1);
    accounts
        .link("s", &Identity::twitch("42", "Streamer", "streamer"))
        .unwrap();
    assert_eq!(accounts.assisted(Platform::Twitch, "1")[0].page_id, "p");
    accounts
        .remove_assistant(Platform::Twitch, "42", "1")
        .unwrap();
    assert!(!accounts.assists(Platform::Twitch, "1", "42"));
    assert!(accounts.assisted(Platform::Twitch, "1").is_empty());
}

#[test]
fn assistants_are_an_allow_list() {
    let accounts = Accounts::new(Database::temporary());
    let assistant = |id: &str, login: &str| Assistant {
        user_id: id.to_string(),
        login: login.to_string(),
        name: login.to_string(),
        avatar: None,
        preview: false,
        go_live: false,
        edit_settings: false,
        remote_control: Access::None,
        secrets: false,
        ai_apps: false,
        last_active: None,
        last_remote_control: None,
    };
    accounts
        .add_assistant(Platform::Kick, "42", &assistant("1", "erik"))
        .unwrap();
    accounts
        .add_assistant(Platform::Kick, "42", &assistant("2", "bob"))
        .unwrap();
    accounts
        .add_assistant(Platform::Kick, "43", &assistant("1", "erik"))
        .unwrap();
    assert_eq!(
        accounts.assistants(Platform::Kick, "42"),
        [assistant("2", "bob"), assistant("1", "erik")]
    );
    assert!(accounts.assists(Platform::Kick, "1", "42"));
    assert!(accounts.assists(Platform::Kick, "1", "43"));
    assert!(!accounts.assists(Platform::Kick, "2", "43"));
    assert!(!accounts.assists(Platform::Kick, "42", "1"));
    assert_eq!(
        accounts.remove_assistant(Platform::Kick, "42", "3"),
        Err(AccountError::UnknownAssistant)
    );
    accounts
        .remove_assistant(Platform::Kick, "42", "1")
        .unwrap();
    assert!(!accounts.assists(Platform::Kick, "1", "42"));
    assert!(accounts.assists(Platform::Kick, "1", "43"));
    assert_eq!(
        accounts.assistants(Platform::Kick, "42"),
        [assistant("2", "bob")]
    );
    for n in 0..49 {
        accounts
            .add_assistant(
                Platform::Kick,
                "42",
                &assistant(&format!("{}", 100 + n), "m"),
            )
            .unwrap();
    }
    assert_eq!(accounts.assistants(Platform::Kick, "42").len(), 50);
    assert_eq!(
        accounts.add_assistant(Platform::Kick, "42", &assistant("200", "late")),
        Err(AccountError::TooManyAssistants)
    );
    accounts
        .add_assistant(Platform::Kick, "42", &assistant("2", "robert"))
        .unwrap();
    assert_eq!(accounts.assistants(Platform::Kick, "42").len(), 50);
    assert!(
        accounts
            .assistants(Platform::Kick, "42")
            .contains(&assistant("2", "robert"))
    );
}

#[test]
fn assistants_have_permissions_only_when_allowed() {
    let accounts = Accounts::new(Database::temporary());
    let assistant = Assistant {
        user_id: "1".to_string(),
        login: "mod".to_string(),
        name: "Mod".to_string(),
        avatar: None,
        preview: false,
        go_live: false,
        edit_settings: false,
        remote_control: Access::None,
        secrets: false,
        ai_apps: false,
        last_active: None,
        last_remote_control: None,
    };
    accounts
        .add_assistant(Platform::Twitch, "42", &assistant)
        .unwrap();
    for permission in [
        Permission::Preview,
        Permission::GoLive,
        Permission::EditSettings,
        Permission::Secrets,
    ] {
        assert!(!accounts.permits(Platform::Twitch, "1", "42", permission));
        assert_eq!(
            accounts.set_assistant_permission(Platform::Twitch, "42", "2", permission, true),
            Err(AccountError::UnknownAssistant)
        );
        assert_eq!(
            accounts.set_assistant_permission(Platform::Kick, "42", "1", permission, true),
            Err(AccountError::UnknownAssistant)
        );
    }
    accounts
        .set_assistant_permission(Platform::Twitch, "42", "1", Permission::Preview, true)
        .unwrap();
    assert!(accounts.permits(Platform::Twitch, "1", "42", Permission::Preview));
    assert!(!accounts.permits(Platform::Twitch, "1", "42", Permission::GoLive));
    assert!(!accounts.permits(Platform::Kick, "1", "42", Permission::Preview));
    assert!(!accounts.permits(Platform::Twitch, "1", "43", Permission::Preview));
    accounts
        .set_assistant_permission(Platform::Twitch, "42", "1", Permission::GoLive, true)
        .unwrap();
    assert!(accounts.permits(Platform::Twitch, "1", "42", Permission::GoLive));
    let shown = Assistant {
        preview: true,
        go_live: true,
        ..assistant.clone()
    };
    assert_eq!(
        accounts.assistants(Platform::Twitch, "42"),
        std::slice::from_ref(&shown)
    );
    accounts
        .add_assistant(Platform::Twitch, "42", &assistant)
        .unwrap();
    assert_eq!(accounts.assistants(Platform::Twitch, "42"), [shown]);
    accounts
        .set_assistant_permission(Platform::Twitch, "42", "1", Permission::Preview, false)
        .unwrap();
    assert!(!accounts.permits(Platform::Twitch, "1", "42", Permission::Preview));
    assert!(accounts.permits(Platform::Twitch, "1", "42", Permission::GoLive));
    accounts
        .set_assistant_permission(Platform::Twitch, "42", "1", Permission::GoLive, false)
        .unwrap();
    assert!(!accounts.permits(Platform::Twitch, "1", "42", Permission::GoLive));
    assert!(accounts.assists(Platform::Twitch, "1", "42"));
}

#[test]
fn assistants_get_remote_control_access_only_when_allowed() {
    let accounts = Accounts::new(Database::temporary());
    let assistant = Assistant {
        user_id: "1".to_string(),
        login: "mod".to_string(),
        name: "Mod".to_string(),
        avatar: None,
        preview: false,
        go_live: false,
        edit_settings: false,
        remote_control: Access::None,
        secrets: false,
        ai_apps: false,
        last_active: None,
        last_remote_control: None,
    };
    accounts
        .add_assistant(Platform::Twitch, "42", &assistant)
        .unwrap();
    let granted = |access| accounts.grants(Platform::Twitch, "1", "42", access);
    assert!(granted(Access::None));
    assert!(!granted(Access::View));
    assert_eq!(
        accounts.set_assistant_access(Platform::Twitch, "42", "2", Access::View),
        Err(AccountError::UnknownAssistant)
    );
    accounts
        .set_assistant_access(Platform::Twitch, "42", "1", Access::View)
        .unwrap();
    assert!(granted(Access::View));
    assert!(!granted(Access::Control));
    accounts
        .set_assistant_access(Platform::Twitch, "42", "1", Access::Control)
        .unwrap();
    assert!(granted(Access::View));
    assert!(granted(Access::Control));
    assert!(!accounts.grants(Platform::Kick, "1", "42", Access::View));
    accounts
        .add_assistant(Platform::Twitch, "42", &assistant)
        .unwrap();
    assert_eq!(
        accounts.assistants(Platform::Twitch, "42")[0].remote_control,
        Access::Control
    );
    accounts
        .set_assistant_access(Platform::Twitch, "42", "1", Access::None)
        .unwrap();
    assert!(!granted(Access::View));
}

#[test]
fn kick_assistants_keep_access_when_renamed_and_follow_the_kick_identity() {
    let accounts = Accounts::new(Database::temporary());
    let streamer = accounts
        .signed_in(
            &Identity::kick("42", "Streamer", "streamer"),
            "s".to_string(),
            "p".to_string(),
            "k".to_string(),
        )
        .unwrap();
    accounts
        .add_assistant(
            Platform::Kick,
            "42",
            &Assistant {
                user_id: "1".to_string(),
                login: "bob".to_string(),
                name: "bob".to_string(),
                avatar: None,
                preview: false,
                go_live: false,
                edit_settings: false,
                remote_control: Access::None,
                secrets: false,
                ai_apps: false,
                last_active: None,
                last_remote_control: None,
            },
        )
        .unwrap();
    assert_eq!(accounts.assisted(Platform::Kick, "1")[0].page_id, "p");
    assert!(accounts.assists(Platform::Kick, "1", "42"));
    accounts
        .signed_in(
            &Identity::kick("1", "Robert", "robert"),
            "m".to_string(),
            "q".to_string(),
            "l".to_string(),
        )
        .unwrap();
    assert!(accounts.assists(Platform::Kick, "1", "42"));
    assert_eq!(accounts.assisted(Platform::Kick, "1")[0].page_id, "p");
    assert_eq!(
        accounts.assistants(Platform::Kick, "42"),
        [Assistant {
            user_id: "1".to_string(),
            login: "robert".to_string(),
            name: "Robert".to_string(),
            avatar: None,
            preview: false,
            go_live: false,
            edit_settings: false,
            remote_control: Access::None,
            secrets: false,
            ai_apps: false,
            last_active: None,
            last_remote_control: None,
        }]
    );
    assert!(accounts.assisted(Platform::Kick, "2").is_empty());
    accounts
        .link("s", &Identity::twitch("7", "Streamer", "streamer"))
        .unwrap();
    accounts.unlink("s", Platform::Kick).unwrap();
    assert!(accounts.assisted(Platform::Kick, "1").is_empty());
    assert_eq!(accounts.get(&streamer.id).unwrap().identities.len(), 1);
    accounts
        .link("s", &Identity::kick("42", "Streamer", "streamer"))
        .unwrap();
    assert_eq!(accounts.assisted(Platform::Kick, "1")[0].page_id, "p");
    accounts.delete("m").unwrap();
    assert!(accounts.assistants(Platform::Kick, "42").is_empty());
    accounts
        .add_assistant(
            Platform::Kick,
            "42",
            &Assistant {
                user_id: "1".to_string(),
                login: "robert".to_string(),
                name: "Robert".to_string(),
                avatar: None,
                preview: false,
                go_live: false,
                edit_settings: false,
                remote_control: Access::None,
                secrets: false,
                ai_apps: false,
                last_active: None,
                last_remote_control: None,
            },
        )
        .unwrap();
    accounts.delete("s").unwrap();
    assert!(accounts.assistants(Platform::Kick, "42").is_empty());
    assert!(!accounts.assists(Platform::Kick, "1", "42"));
}

#[test]
fn pages_find_their_account() {
    let accounts = Accounts::new(Database::temporary());
    accounts
        .signed_in(
            &Identity {
                avatar: Some("https://example.com/a.png".to_string()),
                ..Identity::twitch("1", "Erik", "erik")
            },
            "1".to_string(),
            "p".to_string(),
            "k".to_string(),
        )
        .unwrap();
    assert_eq!(accounts.of_page("q"), None);
    let account = accounts.of_page("p").unwrap();
    assert_eq!(account.avatar(), Some("https://example.com/a.png"));
    assert_eq!(
        account.twitch().unwrap().avatar.as_deref(),
        Some("https://example.com/a.png")
    );
    sign_in(&accounts, "1", "Erik", "erik", "p", "k").unwrap();
    assert_eq!(accounts.of_page("p").unwrap().avatar(), None);
}

#[test]
fn the_avatar_is_the_first_identity_that_has_one() {
    let with = |identity: Identity, avatar: &str| Identity {
        avatar: Some(avatar.to_string()),
        ..identity
    };
    let mut account = Account {
        identities: vec![
            Identity::twitch("1", "Erik", "erik"),
            with(
                Identity::kick("2", "Erik", "erik"),
                "https://example.com/k.png",
            ),
            with(Identity::google("3", "Erik"), "https://example.com/g.png"),
        ],
        ..Account::default()
    };
    assert_eq!(account.avatar(), Some("https://example.com/k.png"));
    account.identities.remove(1);
    assert_eq!(account.avatar(), Some("https://example.com/g.png"));
    account.identities[0].avatar = Some("https://example.com/t.png".to_string());
    assert_eq!(account.avatar(), Some("https://example.com/t.png"));
    account.identities.clear();
    assert_eq!(account.avatar(), None);
}

#[test]
fn keys_are_replaced() {
    let accounts = Accounts::new(Database::temporary());
    sign_in(&accounts, "1", "Erik", "erik", "p", "k").unwrap();
    assert_eq!(accounts.page_of_moblin_cloud_key("k").as_deref(), Some("p"));
    assert_eq!(
        accounts.replace_moblin_cloud_key("2", "n".to_string()),
        Err(AccountError::Unknown)
    );
    let account = accounts
        .replace_moblin_cloud_key("1", "n".to_string())
        .unwrap();
    assert_eq!(account.page_id, "p");
    assert_eq!(account.moblin_cloud_key, "n");
    assert_eq!(accounts.page_of_moblin_cloud_key("k"), None);
    assert_eq!(accounts.page_of_moblin_cloud_key("n").as_deref(), Some("p"));
}

#[test]
fn at_most_20_devices_are_kept_per_account() {
    let accounts = Accounts::new(Database::temporary());
    sign_in(&accounts, "1", "Erik", "erik", "p", "k").unwrap();
    for device in 0..25 {
        accounts.seen_device("p", &device.to_string()).unwrap();
    }
    let names: HashMap<String, String> = accounts
        .known_devices("p")
        .into_iter()
        .map(|device| (device.id, device.name))
        .collect();
    assert_eq!(names.len(), 20);
    assert!((0..5).all(|device| !names.contains_key(&device.to_string())));
    assert_eq!(names["5"], "Moblin 6");
    assert_eq!(names["20"], "Moblin 1");
    assert_eq!(names["24"], "Moblin 5");
}

#[test]
fn known_devices_are_listed_last_seen_first() {
    let accounts = Accounts::new(Database::temporary());
    sign_in(&accounts, "1", "Erik", "erik", "p", "k").unwrap();
    accounts.seen_device("p", "a").unwrap();
    accounts.seen_device("p", "b").unwrap();
    accounts.left_device("q", "a");
    let ids = |accounts: &Accounts| {
        accounts
            .known_devices("p")
            .into_iter()
            .map(|device| device.id)
            .collect::<Vec<_>>()
    };
    assert_eq!(ids(&accounts), ["b", "a"]);
    accounts
        .database
        .lock()
        .execute("UPDATE devices SET last_seen = 0", [])
        .unwrap();
    accounts.left_device("p", "a");
    assert_eq!(ids(&accounts), ["a", "b"]);
    assert_eq!(accounts.known_devices("p")[0].name, "Moblin 1");
    assert_eq!(accounts.known_devices("p")[1].last_seen, 0);
}

#[test]
fn devices_get_a_name_when_first_seen() {
    let accounts = Accounts::new(Database::temporary());
    sign_in(&accounts, "1", "Erik", "erik", "p", "k").unwrap();
    sign_in(&accounts, "2", "Other", "other", "q", "l").unwrap();
    assert_eq!(accounts.seen_device("r", "a"), None);
    let seen = |page_id: &str, device: &str| accounts.seen_device(page_id, device).unwrap();
    assert_eq!(seen("p", "a"), "Moblin 1");
    assert_eq!(seen("p", "b"), "Moblin 2");
    assert_eq!(seen("q", "a"), "Moblin 1");
    assert_eq!(seen("p", "a"), "Moblin 1");
    accounts
        .database
        .lock()
        .execute(
            "UPDATE devices SET last_seen = 0 WHERE account = '1' AND id = 'a'",
            [],
        )
        .unwrap();
    assert_eq!(seen("p", "c"), "Moblin 1");
    assert_eq!(seen("p", "a"), "Moblin 3");
    assert_eq!(
        accounts.rename_device("p", "d", "Backup"),
        Err(AccountError::UnknownDevice)
    );
    accounts.rename_device("p", "b", "Backup").unwrap();
    accounts.rename_device("q", "a", "Other").unwrap();
    assert_eq!(
        accounts.remove_device("p", "x"),
        Err(AccountError::UnknownDevice)
    );
    accounts.seen_device("p", "x").unwrap();
    accounts.remove_device("p", "x").unwrap();
    assert_eq!(seen("p", "d"), "Moblin 2");
    assert_eq!(
        accounts
            .known_devices("p")
            .into_iter()
            .map(|device| (device.id, device.name))
            .collect::<HashMap<_, _>>(),
        HashMap::from([
            ("a".to_string(), "Moblin 3".to_string()),
            ("b".to_string(), "Backup".to_string()),
            ("c".to_string(), "Moblin 1".to_string()),
            ("d".to_string(), "Moblin 2".to_string())
        ])
    );
}

#[test]
fn signing_out_ends_sessions() {
    let accounts = Accounts::new(Database::temporary());
    assert_eq!(accounts.sign_out("1"), Err(AccountError::Unknown));
    sign_in(&accounts, "1", "Erik", "erik", "p", "k").unwrap();
    assert_eq!(accounts.sign_out("1").unwrap().sessions, 1);
    assert_eq!(
        sign_in(&accounts, "1", "Erik", "erik", "q", "o")
            .unwrap()
            .sessions,
        1
    );
}

#[test]
fn paypal_connects_only_the_latest_onboarding() {
    let accounts = Accounts::new(Database::temporary());
    assert_eq!(
        accounts.start_paypal("1", "a".to_string()),
        Err(AccountError::Unknown)
    );
    sign_in(&accounts, "1", "Erik", "erik", "p", "k").unwrap();
    accounts.start_paypal("1", "a".to_string()).unwrap();
    accounts.start_paypal("1", "b".to_string()).unwrap();
    let account = accounts
        .connect_paypal("1", "a", "MERCHANT00001".to_string())
        .unwrap();
    assert_eq!(account.merchant_id, None);
    let account = accounts
        .connect_paypal("1", "b", "MERCHANT00002".to_string())
        .unwrap();
    assert_eq!(account.merchant_id.as_deref(), Some("MERCHANT00002"));
    assert_eq!(account.paypal_tracking_id, None);
    accounts.start_paypal("1", "c".to_string()).unwrap();
    assert_eq!(
        accounts.get("1").unwrap().merchant_id.as_deref(),
        Some("MERCHANT00002")
    );
    assert_eq!(accounts.of_paypal_tracking_id("c").as_deref(), Some("1"));
    assert_eq!(accounts.of_paypal_tracking_id("b"), None);
    assert!(accounts.disconnect_paypal("MERCHANT00001").is_empty());
    assert_eq!(accounts.disconnect_paypal("MERCHANT00002"), ["1"]);
    assert_eq!(accounts.get("1").unwrap().merchant_id, None);
    accounts.start_paypal("1", "d".to_string()).unwrap();
    accounts
        .connect_paypal("1", "d", "MERCHANT00003".to_string())
        .unwrap();
    accounts.start_paypal("1", "e".to_string()).unwrap();
    let account = accounts.forget_paypal("1").unwrap();
    assert_eq!(account.merchant_id, None);
    assert_eq!(account.paypal_tracking_id, None);
    assert_eq!(accounts.forget_paypal("2"), Err(AccountError::Unknown));
}

#[test]
fn stripe_is_ready_only_for_the_current_account() {
    let accounts = Accounts::new(Database::temporary());
    assert_eq!(
        accounts.start_stripe("1", "acct_1".to_string()),
        Err(AccountError::Unknown)
    );
    sign_in(&accounts, "1", "Erik", "erik", "p", "k").unwrap();
    accounts.start_stripe("1", "acct_1".to_string()).unwrap();
    assert!(
        !accounts
            .stripe_ready("1", "acct_2", true)
            .unwrap()
            .stripe_ready
    );
    assert!(
        accounts
            .stripe_ready("1", "acct_1", true)
            .unwrap()
            .stripe_ready
    );
    assert!(
        accounts
            .start_stripe("1", "acct_1".to_string())
            .unwrap()
            .stripe_ready
    );
    let account = accounts.start_stripe("1", "acct_2".to_string()).unwrap();
    assert_eq!(account.stripe_account_id.as_deref(), Some("acct_2"));
    assert!(!account.stripe_ready);
    accounts.stripe_ready("1", "acct_2", true).unwrap();
    let account = accounts.forget_stripe("1").unwrap();
    assert_eq!(account.stripe_account_id, None);
    assert!(!account.stripe_ready);
}

#[test]
fn logins_find_pages() {
    let accounts = Accounts::new(Database::temporary());
    assert_eq!(accounts.page_of_login(Platform::Twitch, "erik"), None);
    sign_in(&accounts, "1", "Erik", "erik", "a", "k").unwrap();
    assert_eq!(
        accounts.page_of_login(Platform::Twitch, "ERIK").as_deref(),
        Some("a")
    );
    assert_eq!(accounts.page_of_login(Platform::Kick, "erik"), None);
    assert_eq!(accounts.page_of_login(Platform::Twitch, "other"), None);
    assert_eq!(accounts.page_of_login(Platform::Twitch, ""), None);
    sign_in(&accounts, "2", "Erik", "erik", "c", "l").unwrap();
    assert_eq!(
        accounts.page_of_login(Platform::Twitch, "erik").as_deref(),
        Some("c")
    );
    assert_eq!(accounts.get("1").unwrap().twitch().unwrap().login, "");
    accounts
        .signed_in(
            &Identity::kick("5", "Erik", "erik"),
            "3".to_string(),
            "d".to_string(),
            "m".to_string(),
        )
        .unwrap();
    assert_eq!(
        accounts.page_of_login(Platform::Kick, "erik").as_deref(),
        Some("d")
    );
    assert_eq!(
        accounts.page_of_login(Platform::Twitch, "erik").as_deref(),
        Some("c")
    );
}

#[test]
fn display_names_are_shown_instead_of_handles_and_are_kept() {
    let accounts = Accounts::new(Database::temporary());
    assert_eq!(
        accounts.set_names("1", "erik", Some("Erik")),
        Err(AccountError::Unknown)
    );
    sign_in(&accounts, "1", "Eerimoq", "erik", "p", "k").unwrap();
    sign_in(&accounts, "2", "Adam", "adam", "q", "l").unwrap();
    assert_eq!(accounts.get("1").unwrap().display_name, None);
    assert_eq!(accounts.get("1").unwrap().shown_name(), "erik");
    let account = accounts.set_names("1", "erik", Some("Erik M")).unwrap();
    assert_eq!(account.display_name.as_deref(), Some("Erik M"));
    assert_eq!(account.shown_name(), "Erik M");
    accounts.set_names("2", "adam", Some("Erik M")).unwrap();
    accounts.set_premium("1", true).unwrap();
    sign_in(&accounts, "1", "Renamed", "renamed", "p", "k").unwrap();
    assert_eq!(accounts.get("1").unwrap().shown_name(), "Erik M");
    assert_eq!(accounts.of_page("p").unwrap().shown_name(), "Erik M");
    assert_eq!(accounts.page("p").unwrap().0.shown_name(), "Erik M");
    assert_eq!(
        accounts.set_names("1", "adam", Some("Erik")),
        Err(AccountError::HandleTaken)
    );
    assert_eq!(accounts.get("1").unwrap().shown_name(), "Erik M");
    let account = accounts.set_names("1", "traveler", None).unwrap();
    assert_eq!(account.display_name, None);
    assert_eq!(account.handle, "traveler");
    assert_eq!(account.shown_name(), "traveler");
    assert_eq!(accounts.get("2").unwrap().shown_name(), "Erik M");
}

#[test]
fn handles_find_pages_and_are_unique() {
    let accounts = Accounts::new(Database::temporary());
    assert_eq!(
        accounts.set_names("1", "erik", None),
        Err(AccountError::Unknown)
    );
    sign_in(&accounts, "1", "Erik", "erik", "p", "k").unwrap();
    sign_in(&accounts, "2", "Adam", "adam", "q", "l").unwrap();
    assert_eq!(accounts.get("1").unwrap().handle, "erik");
    assert_eq!(accounts.page_of_handle("erik").as_deref(), Some("p"));
    assert_eq!(accounts.page_of_handle(" Erik ").as_deref(), Some("p"));
    assert_eq!(accounts.page_of_handle("traveler"), None);
    assert_eq!(
        accounts.set_names("2", "erik", None),
        Err(AccountError::HandleTaken)
    );
    assert_eq!(accounts.get("2").unwrap().handle, "adam");
    assert_eq!(accounts.get("1").unwrap().page_id, "p");
    assert_eq!(
        accounts.set_names("1", "erik", None).unwrap().handle,
        "erik"
    );
    accounts.set_premium("1", true).unwrap();
    assert_eq!(accounts.get("1").unwrap().handle, "erik");
    assert_eq!(
        accounts.set_names("1", "traveler", None).unwrap().handle,
        "traveler"
    );
    assert_eq!(accounts.page_of_handle("erik"), None);
    assert_eq!(accounts.page_of_handle("traveler").as_deref(), Some("p"));
    accounts.set_names("2", "erik", None).unwrap();
    assert_eq!(accounts.page_of_handle("erik").as_deref(), Some("q"));
    assert_eq!(accounts.page_of_handle("adam"), None);
    accounts.delete("2").unwrap();
    assert_eq!(accounts.page_of_handle("erik"), None);
    accounts.set_names("1", "erik", None).unwrap();
    assert_eq!(accounts.page_of_handle("erik").as_deref(), Some("p"));
}

#[test]
fn new_accounts_are_named_after_their_login_or_close_to_it() {
    let accounts = Accounts::new(Database::temporary());
    let handle = |id: &str, login: &str, page_id: &str| {
        sign_in(&accounts, id, "Name", login, page_id, page_id)
            .unwrap()
            .handle
    };
    assert_eq!(handle("1", "Erik", "a"), "erik");
    assert_eq!(accounts.page_of_handle("erik").as_deref(), Some("a"));
    assert_eq!(handle("1", "eerimoq", "a"), "erik");
    assert_eq!(accounts.page_of_handle("eerimoq"), None);
    let kick = accounts
        .signed_in(
            &Identity::kick("1", "Erik", "erik"),
            "2".to_string(),
            "b".to_string(),
            "b".to_string(),
        )
        .unwrap();
    assert_eq!(kick.handle, "erik2");
    assert_eq!(accounts.page_of_handle("erik").as_deref(), Some("a"));
    assert_eq!(accounts.page_of_handle("erik2").as_deref(), Some("b"));
    assert_eq!(handle("3", "admin", "c"), "admin2");
    assert_eq!(handle("4", "twitch", "d"), "twitch2");
    assert_eq!(handle("5", "ab", "e"), "streamer2");
    assert_eq!(handle("6", "with-dash", "f"), "with_dash");
    assert_eq!(
        handle("7", "abcdefghijklmnopqrstuvwxyz", "g"),
        "abcdefghijklmnopqrstuvwxy"
    );
    assert_eq!(handle("8", "", "h"), "streamer3");
    assert_eq!(handle("9", "abc_1", "i"), "abc_1");
    assert_eq!(handle("10", " ERIK ", "j"), "erik3");
    assert_eq!(
        handle("11", "abcdefghijklmnopqrstuvwxy", "k"),
        "abcdefghijklmnopqrstuvwx2"
    );
    assert_eq!(handle("12", "räk", "l"), "r_k");
    assert_eq!(handle("13", "Admin", "m"), "admin3");
    accounts.set_names("1", "traveler", None).unwrap();
    assert_eq!(handle("1", "erik", "a"), "traveler");
    assert_eq!(handle("14", "erik", "n"), "erik");
}

#[test]
fn premium_accounts_are_counted() {
    let accounts = Accounts::new(Database::temporary());
    assert_eq!(accounts.stats().premium, 0);
    sign_in(&accounts, "1", "Erik", "erik", "p", "k").unwrap();
    sign_in(&accounts, "2", "Other", "other", "q", "l").unwrap();
    let stats = accounts.stats();
    assert_eq!((stats.total, stats.premium), (2, 0));
    accounts.set_premium("2", true).unwrap();
    assert_eq!(accounts.stats().premium, 1);
    accounts.set_premium("1", true).unwrap();
    assert_eq!(accounts.stats().premium, 2);
    accounts.set_premium("2", false).unwrap();
    assert_eq!(accounts.stats().premium, 1);
}

#[test]
fn accounts_are_made_premium() {
    let accounts = Accounts::new(Database::temporary());
    assert_eq!(accounts.set_premium("1", true), Err(AccountError::Unknown));
    sign_in(&accounts, "1", "Erik", "erik", "p", "k").unwrap();
    sign_in(&accounts, "2", "Adam", "adam", "q", "l").unwrap();
    assert!(accounts.premium(AccountOrder::SignedUp, 0).is_empty());
    assert!(accounts.set_premium("1", true).unwrap().premium);
    assert!(accounts.set_premium("2", true).unwrap().premium);
    assert!(accounts.get("1").unwrap().premium);
    assert!(accounts.of_page("p").unwrap().premium);
    let ids = |list: Vec<Account>| {
        list.into_iter()
            .map(|account| account.id)
            .collect::<Vec<_>>()
    };
    assert_eq!(ids(accounts.premium(AccountOrder::SignedUp, 0)), ["2", "1"]);
    assert_eq!(ids(accounts.premium(AccountOrder::SignedUp, 1)), ["1"]);
    assert!(!accounts.set_premium("1", false).unwrap().premium);
    assert_eq!(ids(accounts.premium(AccountOrder::SignedUp, 0)), ["2"]);
}

#[test]
fn accounts_are_verified_until_it_is_taken_away() {
    let accounts = Accounts::new(Database::temporary());
    assert_eq!(accounts.set_verified("1", true), Err(AccountError::Unknown));
    sign_in(&accounts, "1", "Erik", "erik", "p", "k").unwrap();
    sign_in(&accounts, "2", "Adam", "adam", "q", "l").unwrap();
    assert!(accounts.verified(AccountOrder::SignedUp, 0).is_empty());
    assert_eq!(accounts.stats().verified, 0);
    assert!(accounts.set_verified("1", true).unwrap().verified);
    assert!(accounts.set_verified("2", true).unwrap().verified);
    assert!(accounts.of_page("p").unwrap().verified);
    let ids = |list: Vec<Account>| {
        list.into_iter()
            .map(|account| account.id)
            .collect::<Vec<_>>()
    };
    assert_eq!(
        ids(accounts.verified(AccountOrder::SignedUp, 0)),
        ["2", "1"]
    );
    assert_eq!(ids(accounts.verified(AccountOrder::SignedUp, 1)), ["1"]);
    assert_eq!(accounts.stats().verified, 2);
    accounts.set_premium("1", true).unwrap();
    accounts
        .set_names("1", "traveler", Some("Traveler"))
        .unwrap();
    sign_in(&accounts, "1", "Erik", "erik", "p", "k").unwrap();
    let account = accounts.get("1").unwrap();
    assert!(account.verified && account.premium && !account.banned);
    accounts.set_banned("1", true).unwrap();
    accounts.set_banned("1", false).unwrap();
    assert!(accounts.get("1").unwrap().verified);
    assert!(!accounts.set_verified("1", false).unwrap().verified);
    assert_eq!(ids(accounts.verified(AccountOrder::SignedUp, 0)), ["2"]);
    assert_eq!(accounts.stats().verified, 1);
}

#[test]
fn a_tile_only_has_the_places_of_verified_accounts_when_asked_for() {
    let database = Database::temporary();
    let accounts = Accounts::new(database.clone());
    let places = Places::new(database);
    sign_in(&accounts, "1", "Erik", "erik", "p", "k").unwrap();
    sign_in(&accounts, "2", "Adam", "adam", "q", "l").unwrap();
    let place = |name: &str, date: &str, tags: &[&str]| NewPlace {
        latitude: 59.33,
        longitude: 18.07,
        name: name.to_string(),
        date: Some(date.to_string()),
        end_date: None,
        text: None,
        picture: None,
        links: Vec::new(),
        spots: Vec::new(),
        tags: tags.iter().map(|tag| tag.to_string()).collect(),
    };
    places
        .shown("p", place("Old", "2020-05-01", &["food"]))
        .unwrap();
    places.shown("p", place("Soon", "2031-02-01", &[])).unwrap();
    places
        .shown("q", place("Other", "2020-06-01", &["food"]))
        .unwrap();
    places
        .shown("q", place("Later", "2031-03-01", &[]))
        .unwrap();
    let found = |tags: &[&str], days: Days| {
        let tags: Vec<String> = tags.iter().map(|tag| tag.to_string()).collect();
        let world = places.tile((0, 0, 0), &tags, &days, true).unwrap();
        let count: u32 = world
            .places
            .iter()
            .map(|entry| match entry {
                TileEntry::Place(_) => 1,
                TileEntry::Cluster { count, .. } => *count,
            })
            .sum();
        let latest: Vec<String> = places
            .latest(
                View::new(-180.0, -85.0, 180.0, 85.0).unwrap(),
                &tags,
                &days,
                true,
                false,
            )
            .latest
            .iter()
            .map(|pin| pin.name.clone())
            .collect();
        (count, latest)
    };
    let all = Days::default;
    let to = |day: &str| Days {
        to: Some(day.to_string()),
        ..Days::default()
    };
    let after = |day: &str| Days {
        after: Some(day.to_string()),
        ..Days::default()
    };
    assert_eq!(found(&[], all()), (0, vec![]));
    accounts.set_verified("1", true).unwrap();
    places.forget_tiles();
    let names = |names: &[&str]| {
        names
            .iter()
            .map(|name| name.to_string())
            .collect::<Vec<_>>()
    };
    assert_eq!(found(&[], all()), (2, names(&["Soon", "Old"])));
    assert_eq!(found(&["food"], all()), (1, names(&["Old"])));
    assert_eq!(found(&[], to("2026-01-01")), (1, names(&["Old"])));
    assert_eq!(found(&[], after("2026-01-01")), (1, names(&["Soon"])));
    assert_eq!(
        places
            .latest(
                View::new(-180.0, -85.0, 180.0, 85.0).unwrap(),
                &[],
                &all(),
                false,
                false
            )
            .latest
            .len(),
        4
    );
    places.shown("p", place("New", "2021-01-01", &[])).unwrap();
    places
        .shown("q", place("Unverified", "2021-01-02", &[]))
        .unwrap();
    places.forget_tiles();
    assert_eq!(found(&[], all()), (3, names(&["Soon", "New", "Old"])));
    accounts.set_verified("2", true).unwrap();
    accounts.set_verified("1", false).unwrap();
    places.forget_tiles();
    assert_eq!(
        found(&[], all()),
        (3, names(&["Later", "Unverified", "Other"]))
    );
}

#[test]
fn accounts_are_searched() {
    let accounts = Accounts::new(Database::temporary());
    let ids = |text: &str| {
        accounts
            .search(text)
            .into_iter()
            .map(|account| account.id)
            .collect::<Vec<_>>()
    };
    sign_in(&accounts, "1", "Erik", "erik", "p1", "k1").unwrap();
    sign_in(&accounts, "2", "Derik", "derik", "p2", "k2").unwrap();
    sign_in(&accounts, "3", "Other", "un_der", "p3", "k3").unwrap();
    sign_in(&accounts, "4", "Fourth", "per%cent", "p4", "k4").unwrap();
    accounts
        .link("3", &Identity::kick("9", "Kicker", "kickerik"))
        .unwrap();
    assert_eq!(ids("erik"), ["1", "2"]);
    assert_eq!(ids(" ERIK "), ["1", "2"]);
    assert_eq!(ids("der"), ["2", "3"]);
    assert_eq!(ids("derik"), ["2"]);
    assert_eq!(ids("n_"), ["3"]);
    assert_eq!(ids("r_"), ["4"]);
    assert!(ids("r%").is_empty());
    assert!(ids("kick").is_empty());
    assert!(ids("fourth").is_empty());
    assert!(ids("9").is_empty());
    assert!(ids("").is_empty());
    assert!(ids(" ").is_empty());
    assert!(ids("nobody").is_empty());
    accounts
        .set_names("4", "wanderer", Some("Globe Trotter"))
        .unwrap();
    assert_eq!(ids("Wand"), ["4"]);
    assert_eq!(ids("anderer"), ["4"]);
    assert_eq!(ids("trotter"), ["4"]);
    assert_eq!(ids(" GLOBE "), ["4"]);
    accounts
        .set_names("2", "derik", Some("Wander Åsa"))
        .unwrap();
    assert_eq!(ids("wand"), ["4", "2"]);
    assert_eq!(ids("ÅSA"), ["2"]);
    assert!(ids("per").is_empty());
    for id in 10..40 {
        let id = id.to_string();
        sign_in(
            &accounts,
            &id,
            "Many",
            &format!("many{id}"),
            &format!("p{id}"),
            &format!("k{id}"),
        )
        .unwrap();
    }
    assert_eq!(ids("many").len(), 20);
    let page = |offset| {
        accounts
            .listed(AccountOrder::SignedUp, offset)
            .into_iter()
            .map(|account| account.handle)
            .collect::<Vec<_>>()
    };
    accounts
        .database
        .lock()
        .execute_batch(
            "UPDATE accounts SET signed_up = 100;
             UPDATE accounts SET signed_up = 200 WHERE handle IN ('many20', 'un_der');",
        )
        .unwrap();
    assert_eq!(page(0).len(), 10);
    assert_eq!(page(0)[..4], ["many20", "un_der", "derik", "erik"]);
    assert_eq!(page(3)[0], "erik");
    assert_eq!(page(30).len(), 4);
    assert_eq!(page(33), ["wanderer"]);
    assert!(page(34).is_empty());
    accounts.set_premium("3", true).unwrap();
    assert_eq!(page(0)[..2], ["many20", "un_der"]);
    accounts
        .database
        .lock()
        .execute_batch(
            "UPDATE accounts SET premium = handle LIKE 'many%', verified = handle NOT LIKE 'many%'",
        )
        .unwrap();
    let handles = |list: Vec<Account>| {
        list.into_iter()
            .map(|account| account.handle)
            .collect::<Vec<_>>()
    };
    assert_eq!(accounts.premium(AccountOrder::SignedUp, 0).len(), 10);
    assert_eq!(
        handles(accounts.premium(AccountOrder::SignedUp, 0))[..2],
        ["many20", "many10"]
    );
    assert_eq!(
        handles(accounts.premium(AccountOrder::SignedUp, 29)),
        ["many39"]
    );
    assert!(accounts.premium(AccountOrder::SignedUp, 30).is_empty());
    assert_eq!(
        handles(accounts.verified(AccountOrder::SignedUp, 0)),
        ["un_der", "derik", "erik", "wanderer"]
    );
    assert_eq!(
        handles(accounts.verified(AccountOrder::SignedUp, 3)),
        ["wanderer"]
    );
    accounts
        .database
        .lock()
        .execute_batch(
            "UPDATE accounts SET last_used = 100;
             UPDATE accounts SET last_used = 300 WHERE handle IN ('erik', 'many30');
             UPDATE accounts SET last_used = 200 WHERE handle IN ('wanderer', 'many25');",
        )
        .unwrap();
    let order = AccountOrder::LastUsed;
    assert_eq!(
        handles(accounts.listed(order, 0))[..5],
        ["erik", "many30", "many25", "wanderer", "derik"]
    );
    assert_eq!(handles(accounts.listed(order, 2))[0], "many25");
    assert_eq!(
        handles(accounts.premium(order, 0))[..3],
        ["many30", "many25", "many10"]
    );
    assert_eq!(
        handles(accounts.verified(order, 0)),
        ["erik", "wanderer", "derik", "un_der"]
    );
}

#[test]
fn admin_keys_are_prefixed() {
    assert_eq!(admin_key_of("123"), Ok("twitch:123".to_string()));
    assert_eq!(admin_key_of(" twitch:123 "), Ok("twitch:123".to_string()));
    assert_eq!(admin_key_of("kick:7"), Ok("kick:7".to_string()));
    assert_eq!(admin_key_of("google:7"), Ok("google:7".to_string()));
    assert!(admin_key_of("kik:7").is_err());
    assert!(admin_key_of("kick:").is_err());
    assert_eq!(admin_key_of(" "), Ok(String::new()));
    assert_eq!(
        Identity::twitch("123", "Erik", "erik").admin_key(),
        "twitch:123"
    );
    assert_eq!(
        Identity::kick("7", "Kicker", "kicker").admin_key(),
        "kick:7"
    );
}

#[test]
fn accounts_are_saved() {
    let path = database::tests::temporary_path("accounts");
    let accounts = Accounts::new(Database::open(&path).unwrap());
    let id = "0123456789abcdef0123456789abcdef";
    accounts
        .signed_in(
            &Identity::twitch("3", "erik", "erik"),
            id.to_string(),
            "p".to_string(),
            "k".to_string(),
        )
        .unwrap();
    let accounts = Accounts::new(Database::open(&path).unwrap());
    assert_eq!(
        accounts.get(id),
        Some(Account {
            id: id.to_string(),
            identities: vec![Identity::twitch("3", "erik", "erik")],
            page_id: "p".to_string(),
            moblin_cloud_key: "k".to_string(),
            handle: "erik".to_string(),
            signed_up: accounts.get(id).unwrap().signed_up,
            last_used: accounts.get(id).unwrap().signed_up,
            ..Account::default()
        })
    );
    database::tests::remove(&path);
}

impl Identity {
    pub fn twitch(id: &str, name: &str, login: &str) -> Self {
        Self {
            platform: Platform::Twitch,
            user_id: id.to_string(),
            login: login.to_string(),
            name: name.to_string(),
            avatar: None,
        }
    }

    pub fn kick(id: &str, name: &str, login: &str) -> Self {
        Self {
            platform: Platform::Kick,
            ..Self::twitch(id, name, login)
        }
    }

    pub fn google(id: &str, name: &str) -> Self {
        Self {
            platform: Platform::Google,
            ..Self::twitch(id, name, "")
        }
    }
}

impl Accounts {
    pub fn assistants(&self, platform: Platform, broadcaster: &str) -> Vec<Assistant> {
        let (twitch, kick) = self.assistants_of(match platform {
            Platform::Twitch => [Some(broadcaster), None],
            Platform::Kick => [None, Some(broadcaster)],
            Platform::Google => [None, None],
        });
        match platform {
            Platform::Twitch => twitch,
            Platform::Kick => kick,
            Platform::Google => Vec::new(),
        }
    }

    pub fn assists(&self, platform: Platform, assistant: &str, broadcaster: &str) -> bool {
        self.rights(platform, assistant, broadcaster).is_some()
    }

    pub fn permits(
        &self,
        platform: Platform,
        assistant: &str,
        broadcaster: &str,
        permission: Permission,
    ) -> bool {
        self.rights(platform, assistant, broadcaster)
            .is_some_and(|rights| rights.permits(permission))
    }

    pub fn grants(
        &self,
        platform: Platform,
        assistant: &str,
        broadcaster: &str,
        access: Access,
    ) -> bool {
        self.rights(platform, assistant, broadcaster)
            .is_some_and(|rights| rights.remote_control >= access)
    }

    pub fn assisted(&self, platform: Platform, assistant: &str) -> Vec<Account> {
        self.assisted_by(match platform {
            Platform::Twitch => [Some(assistant), None],
            Platform::Kick => [None, Some(assistant)],
            Platform::Google => [None, None],
        })
        .into_iter()
        .map(|(_, account)| account)
        .collect()
    }
}

#[test]
fn banned_accounts_are_only_found_by_id_until_the_ban_is_lifted() {
    let database = Database::temporary();
    let accounts = Accounts::new(database.clone());
    sign_in(&accounts, "1", "Erik", "erik", "p", "k").unwrap();
    sign_in(&accounts, "2", "Other", "other", "q", "l").unwrap();
    database
        .lock()
        .execute_batch(
            "INSERT INTO places (id, page, latitude, longitude, name, links, cell)
             VALUES ('a', 'p', 59.33, 18.07, 'Stockholm', '[]', 7);
             INSERT INTO place_tags (place, tag, position, cell) VALUES ('a', 'sweden', 0, 7);
             INSERT INTO places (id, page, latitude, longitude, name, links, cell, public)
             VALUES ('b', 'p', 59.36, 18.0, 'Solna', '[]', -1, 0);
             INSERT INTO place_tags (place, tag, position, cell) VALUES ('b', 'draft', 0, -1);",
        )
        .unwrap();
    let cells = || -> (i64, i64) {
        database
            .lock()
            .query_row(
                "SELECT places.cell, place_tags.cell FROM places JOIN place_tags ON place = id
                 WHERE id = 'a'",
                [],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .unwrap()
    };
    let counted = || -> Vec<String> {
        query_all(
            &database.lock(),
            "SELECT tag FROM tag_counts",
            [],
            |row| row.get(0),
            "read tag counts",
        )
    };
    assert_eq!(counted(), ["sweden"]);
    assert_eq!(accounts.set_banned("3", true), Err(AccountError::Unknown));
    assert_eq!(accounts.banned(), []);
    let banned = accounts.set_banned("1", true).unwrap();
    assert!(banned.banned);
    assert_eq!(banned.sessions, 1);
    assert_eq!(accounts.set_banned("1", true).unwrap().sessions, 1);
    assert_eq!(accounts.get("1").as_ref(), Some(&banned));
    assert_eq!(accounts.banned(), [banned]);
    assert_eq!(accounts.of_page("p"), None);
    assert!(accounts.page("p").is_none());
    assert_eq!(accounts.page_of_handle("erik"), None);
    assert_eq!(accounts.page_of_login(Platform::Twitch, "erik"), None);
    assert_eq!(
        accounts.pages_of_logins(&[(Platform::Twitch, "erik".to_string())]),
        []
    );
    assert_eq!(accounts.page_of_moblin_cloud_key("k"), None);
    assert_eq!(accounts.mapped("erik"), []);
    assert_eq!(cells(), (-1, -1));
    assert_eq!(counted(), Vec::<String>::new());
    assert_eq!(accounts.of_page("q").unwrap().id, "2");
    assert_eq!(
        accounts.set_names("2", "erik", None),
        Err(AccountError::HandleTaken)
    );
    assert!(accounts.set_premium("1", true).unwrap().banned);
    assert!(accounts.get("1").unwrap().banned);
    let lifted = accounts.set_banned("1", false).unwrap();
    assert!(!lifted.banned);
    assert_eq!(lifted.sessions, 2);
    assert_eq!(accounts.banned(), []);
    assert_eq!(accounts.of_page("p").unwrap().id, "1");
    assert_eq!(accounts.page_of_handle("erik").as_deref(), Some("p"));
    assert_eq!(accounts.page_of_moblin_cloud_key("k").as_deref(), Some("p"));
    assert_eq!(accounts.mapped("erik").len(), 1);
    assert_eq!(cells(), (cell(59.33, 18.07), cell(59.33, 18.07)));
    assert_eq!(counted(), ["sweden"]);
    let private: (i64, i64) = database
        .lock()
        .query_row(
            "SELECT places.cell, place_tags.cell FROM places JOIN place_tags ON place = id
             WHERE id = 'b'",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .unwrap();
    assert_eq!(private, (-1, -1));
    database
        .lock()
        .execute("UPDATE places SET public = 0 WHERE id = 'a'", [])
        .unwrap();
    assert_eq!(accounts.mapped("erik"), []);
}

#[test]
fn google_comes_last_and_is_never_the_shown_channel() {
    let accounts = Accounts::new(Database::temporary());
    let account = accounts
        .signed_in(
            &Identity::google("100", "Erik Lastname"),
            "1".to_string(),
            "p".to_string(),
            "k".to_string(),
        )
        .unwrap();
    assert_eq!(account.handle, "streamer2");
    assert_eq!(account.name(), "streamer2");
    let account = accounts
        .link("1", &Identity::kick("7", "Kicker", "kicker"))
        .unwrap();
    assert_eq!(
        account.identities,
        [
            Identity::kick("7", "Kicker", "kicker"),
            Identity::google("100", "Erik Lastname")
        ]
    );
    assert_eq!(account.name(), "Kicker");
    let account = accounts
        .link("1", &Identity::twitch("5", "Erik", "erik"))
        .unwrap();
    assert_eq!(
        account.identities,
        [
            Identity::twitch("5", "Erik", "erik"),
            Identity::kick("7", "Kicker", "kicker"),
            Identity::google("100", "Erik Lastname")
        ]
    );
    assert_eq!(accounts.rights(Platform::Google, "100", "100"), None);
    assert_eq!(accounts.page_of_login(Platform::Google, ""), None);
    accounts.delete("1").unwrap();
    assert_eq!(accounts.account_of_identity(Platform::Google, "100"), None);
}

#[test]
fn an_account_is_used_at_most_once_a_day() {
    let accounts = Accounts::new(Database::temporary());
    sign_in(&accounts, "1", "Erik", "erik", "p", "k").unwrap();
    sign_in(&accounts, "2", "Other", "other", "q", "l").unwrap();
    let set = |id: &str, last_used: u64| {
        accounts
            .database
            .lock()
            .execute(
                "UPDATE accounts SET last_used = ?2 WHERE id = ?1",
                params![id, last_used],
            )
            .unwrap();
    };
    let last_used = |id: &str| accounts.get(id).unwrap().last_used;
    let used = |id: &str| accounts.used(&accounts.get(id).unwrap());
    set("2", 5);
    let recent = now() - 23 * 60 * 60;
    set("1", recent);
    used("1");
    assert_eq!(last_used("1"), recent);
    accounts.seen_device("p", "a").unwrap();
    assert_eq!(last_used("1"), recent);
    set("1", now() - 25 * 60 * 60);
    used("1");
    assert!(last_used("1").abs_diff(now()) < 60);
    set("1", 0);
    let stale = accounts.get("1").unwrap();
    accounts.seen_device("p", "a").unwrap();
    assert!(last_used("1").abs_diff(now()) < 60);
    set("1", recent);
    accounts.used(&stale);
    assert_eq!(last_used("1"), recent);
    assert_eq!(last_used("2"), 5);
}
