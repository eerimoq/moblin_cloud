use super::*;

fn apps() -> Apps {
    Apps::new(Database::temporary())
}

fn connected(apps: &Apps, secret: &str) -> App {
    apps.add(
        "1",
        0,
        NewApp {
            name: "Claude",
            client: Some(("client", "claude.ai")),
            permissions: Permissions::default(),
            secret,
        },
    )
    .unwrap()
}

#[test]
fn only_public_addresses_are_fetched() {
    for address in [
        "0.0.0.0",
        "10.0.0.1",
        "100.64.0.1",
        "127.0.0.1",
        "169.254.169.254",
        "172.16.0.1",
        "172.31.255.255",
        "192.0.2.1",
        "192.168.1.1",
        "198.18.0.1",
        "224.0.0.1",
        "255.255.255.255",
        "::",
        "::1",
        "::ffff:127.0.0.1",
        "64:ff9b::a00:1",
        "fc00::1",
        "fe80::1",
        "ff02::1",
        "2001:db8::1",
        "2002:7f00:1::",
    ] {
        assert!(!is_public(address.parse().unwrap()), "{address}");
    }
    for address in [
        "1.1.1.1",
        "100.128.0.1",
        "172.32.0.1",
        "2606:4700::1111",
        "2001:4860::1",
    ] {
        assert!(is_public(address.parse().unwrap()), "{address}");
    }
}

#[test]
fn only_https_addresses_with_a_path_are_app_documents() {
    assert!(metadata_url("https://claude.ai/oauth/client").is_some());
    for client_id in [
        "",
        "client",
        "http://claude.ai/oauth/client",
        "https://claude.ai",
        "https://claude.ai:8443/client",
        "https://127.0.0.1/client",
        "https://[::1]/client",
        "https://user@claude.ai/client",
        "https://claude.ai/client#part",
        "file:///etc/passwd",
    ] {
        assert!(metadata_url(client_id).is_none(), "{client_id}");
    }
}

#[tokio::test]
async fn a_name_of_this_computer_is_not_fetched() {
    assert!(apps().client("https://localhost/client").await.is_none());
}

#[test]
fn an_app_document_names_its_own_address() {
    let document = br#"{"client_id": "https://a.example/app", "client_name": "App", "redirect_uris": ["https://a.example/back"]}"#;
    assert_eq!(
        client_of_metadata("https://a.example/app", document),
        AppClient::new(Some("App"), vec!["https://a.example/back".to_string()])
    );
    assert!(client_of_metadata("https://b.example/app", document).is_none());
    assert!(client_of_metadata("https://a.example/app", b"<html>").is_none());
}

#[test]
fn redirects_are_exact_but_for_the_port_on_this_computer() {
    let client = AppClient::new(
        None,
        vec![
            "https://claude.ai/callback".to_string(),
            "http://localhost/callback".to_string(),
            "http://127.0.0.1:1234/callback".to_string(),
        ],
    )
    .unwrap();
    assert_eq!(client.name, "Unnamed app");
    for uri in [
        "https://claude.ai/callback",
        "http://localhost:3118/callback",
        "http://127.0.0.1:5/callback",
    ] {
        assert!(client.redirects_to(uri), "{uri}");
    }
    for uri in [
        "",
        "https://claude.ai/callback/",
        "https://claude.ai:8443/callback",
        "https://claude.ai/callback?a=b",
        "https://evil.example/callback",
        "http://claude.ai/callback",
        "http://localhost:3118/other",
        "http://localhost.evil.example/callback",
    ] {
        assert!(!client.redirects_to(uri), "{uri}");
    }
    for uri in [
        "http://claude.ai/callback",
        "http://192.168.1.2/callback",
        "javascript:alert(1)",
        "https://user@claude.ai/callback",
        "https://claude.ai/callback#part",
    ] {
        assert!(
            AppClient::new(None, vec![uri.to_string()]).is_none(),
            "{uri}"
        );
    }
    assert!(AppClient::new(None, Vec::new()).is_none());
}

#[test]
fn going_live_and_moderating_need_control_and_seeing_the_stream_and_secrets_needs_view() {
    let scope = |remote_control| {
        Permissions {
            remote_control,
            go_live: true,
            edit_settings: true,
            preview: true,
            secrets: true,
            moderate: true,
        }
        .normalize()
        .scope()
    };
    assert_eq!(scope(Access::None), "read edit_settings");
    assert_eq!(
        scope(Access::View),
        "read view preview edit_settings secrets"
    );
    assert_eq!(
        scope(Access::Control),
        "read control go_live preview edit_settings secrets moderate"
    );
}

#[test]
fn a_refresh_token_is_replaced_and_a_stolen_one_disconnects_the_app() {
    let apps = apps();
    let app = connected(&apps, "first");
    assert_eq!(apps.refresh("first", "other", "second"), Ok(None));
    assert_eq!(
        apps.refresh("first", "client", "second"),
        Ok(Some(app.clone()))
    );
    assert_eq!(
        apps.refresh("first", "client", "third"),
        Ok(Some(app.clone()))
    );
    assert_eq!(apps.refresh("second", "client", "fourth"), Ok(None));
    assert_eq!(
        apps.refresh("third", "client", "fourth"),
        Ok(Some(app.clone()))
    );
    apps.database
        .lock()
        .execute("UPDATE app_grants SET rotated_at = 1", [])
        .unwrap();
    assert_eq!(apps.refresh("third", "client", "fifth"), Ok(None));
    assert_eq!(apps.get(&app.id), None);
}

#[test]
fn using_a_replaced_refresh_token_again_does_not_give_it_more_time() {
    let apps = apps();
    connected(&apps, "first");
    apps.refresh("first", "client", "second").unwrap().unwrap();
    let replaced = now() - 50;
    apps.database
        .lock()
        .execute("UPDATE app_grants SET rotated_at = ?1", [replaced])
        .unwrap();
    apps.refresh("first", "client", "third").unwrap().unwrap();
    let rotated_at: u64 = apps
        .database
        .read()
        .query_row("SELECT rotated_at FROM app_grants", [], |row| row.get(0))
        .unwrap();
    assert_eq!(rotated_at, replaced);
}

#[test]
fn secrets_are_only_stored_hashed() {
    let apps = apps();
    connected(&apps, "first");
    let stored: String = apps
        .database
        .read()
        .query_row("SELECT secret FROM app_grants", [], |row| row.get(0))
        .unwrap();
    assert_eq!(stored, hash("first"));
}

#[test]
fn an_account_has_at_most_50_apps_and_signed_out_ones_make_room() {
    let apps = apps();
    for number in 0..50 {
        connected(&apps, &number.to_string());
    }
    let new = || NewApp {
        name: "Token",
        client: None,
        permissions: Permissions::default(),
        secret: "token",
    };
    assert_eq!(apps.add("1", 0, new()), Err(AppError::TooMany));
    assert!(apps.add("1", 1, new()).is_ok());
    assert!(apps.of_token("token").is_some());
    assert!(apps.of_token("1").is_none());
}

#[test]
fn the_apps_are_counted_with_their_accounts_and_the_ones_used_lately() {
    let apps = apps();
    assert_eq!(apps.stats(), AppStats::default());
    let used = connected(&apps, "first");
    let old = connected(&apps, "second");
    apps.add(
        "2",
        0,
        NewApp {
            name: "Token",
            client: None,
            permissions: Permissions::default(),
            secret: "third",
        },
    )
    .unwrap();
    apps.used(&used);
    apps.database
        .lock()
        .execute(
            "UPDATE app_grants SET last_used = ?2 WHERE id = ?1",
            params![old.id, now() - 8 * 24 * 60 * 60],
        )
        .unwrap();
    assert_eq!(
        apps.stats(),
        AppStats {
            total: 3,
            accounts: 2,
            recent: 1,
        }
    );
}
