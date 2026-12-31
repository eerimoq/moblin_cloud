use std::time::Duration;

use axum::http::StatusCode;
use futures_util::StreamExt;
use serde_json::{Value, json};

use crate::api::test_utils::*;

#[tokio::test]
async fn admin_stats() {
    let (address, api) = start_api(None).await;
    let client = reqwest::Client::new();
    let url = format!("http://{address}/admin/overview");
    let response = client.get(&url).send().await.unwrap();
    assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
    let (session, moblin_cloud_key, _) = streamer(&api);
    let response = client.get(&url).bearer_auth(&session).send().await.unwrap();
    assert_eq!(response.status(), StatusCode::FORBIDDEN);
    let account: Value = json_as(&address, &session, "/account").await;
    assert_eq!(account["admin"], false);
    create_account(&api, "admin", "Admin", "admin");
    let admin = api.auth.session("admin", 0);
    let account: Value = json_as(&address, &admin, "/account").await;
    assert_eq!(account["admin"], true);
    api.counters.bump("tipOrders");
    api.counters.bump("tipOrders");
    api.tool_call_counts.done("list_pages", None);
    api.tool_call_counts.done("select", Some("scene"));
    api.tool_call_counts
        .failed("select", Some("scene"), "offline");
    api.apps
        .add(
            "1",
            0,
            crate::apps::NewApp {
                name: "Test",
                client: None,
                permissions: Default::default(),
                secret: "secret",
            },
        )
        .unwrap();
    for (page, name) in [
        ("first", "Home"),
        ("second", "Harbour"),
        ("second", "Station"),
    ] {
        api.places
            .shown(
                page,
                crate::places::NewPlace {
                    name: name.to_string(),
                    ..Default::default()
                },
            )
            .unwrap();
    }
    let _socket = connect(&address, &moblin_cloud_key).await;
    let response = client.get(&url).bearer_auth(&admin).send().await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let mut stats: Value = response.json().await.unwrap();
    let server = stats.as_object_mut().unwrap().remove("server").unwrap();
    let database = stats.as_object_mut().unwrap().remove("database").unwrap();
    assert!(database["bytes"].as_u64().unwrap() > 0);
    assert!(
        database["tables"]
            .as_array()
            .unwrap()
            .contains(&json!({"name": "places", "rows": 3}))
    );
    let mut messages = stats["moblin"]
        .as_object_mut()
        .unwrap()
        .remove("messages")
        .unwrap();
    let mut connected = stats["moblin"]
        .as_object_mut()
        .unwrap()
        .remove("connected")
        .unwrap();
    for moblin in connected.as_array_mut().unwrap() {
        let account = moblin.as_object_mut().unwrap();
        assert!(account.remove("since").unwrap().as_u64().unwrap() > 0);
        account.remove("account");
    }
    assert_eq!(connected, json!([{"device": "Moblin 1"}]));
    for kinds in ["sent", "received"] {
        for kind in messages[kinds].as_array_mut().unwrap() {
            assert!(
                kind.as_object_mut()
                    .unwrap()
                    .remove("bytes")
                    .unwrap()
                    .as_u64()
                    .unwrap()
                    > 0
            );
        }
    }
    assert_eq!(
        messages,
        json!({
            "sent": [
                {"kind": "hello", "messages": 1},
                {"kind": "identified", "messages": 1},
            ],
            "received": [{"kind": "identify", "messages": 1}],
        })
    );
    assert_eq!(server["version"], "dev");
    assert_eq!(server["started"], 0);
    assert!(server["now"].as_u64().unwrap() > 0);
    assert_eq!(
        server["integrations"],
        json!({"twitch": false, "kick": false, "google": false, "paypal": false, "stripe": false})
    );
    assert_eq!(
        server["twitchRateLimit"],
        json!({"bucket": null, "peak": 0, "requests": 0, "throttled": 0})
    );
    assert_eq!(
        server["requests"],
        json!({
            "total": 5,
            "statuses": {"101": 1, "200": 2, "401": 1, "403": 1},
            "endpoints": [
                {"method": "GET", "path": "/account", "total": 2, "statuses": {"200": 2}},
                {"method": "GET", "path": "/admin/overview", "total": 2, "statuses": {"401": 1, "403": 1}},
                {"method": "GET", "path": "/remote-control/streamer/{key}", "total": 1, "statuses": {"101": 1}},
            ],
        })
    );
    assert_eq!(
        stats,
        json!({
            "accounts": {"total": 2, "paypal": 0, "stripe": 0, "premium": 0, "verified": 0},
            "places": {"most": 2},
            "moblin": {"connectedDevices": 1},
            "pending": {"orders": 0, "deliveries": 0},
            "counters": [
                {"name": "tipOrders", "today": 2, "week": 2, "total": 2},
            ],
            "toolCalls": {
                "done": 2,
                "failed": {"offline": 1},
                "tools": [
                    {"name": "select", "kind": "scene", "done": 1, "failed": {"offline": 1}},
                    {"name": "list_pages", "done": 1, "failed": {}},
                ],
            },
            "apps": {"total": 1, "accounts": 1, "recent": 0},
            "signIn": {"restricted": false, "allowed": [], "requests": []},
            "banned": [],
            "admins": [
                {
                    "platform": "twitch",
                    "userId": "admin",
                    "account": {
                        "id": "admin",
                        "name": "admin2",
                        "handle": "admin2",
                        "avatar": null,
                        "identities": [
                            {"platform": "twitch", "userId": "admin", "login": "admin"},
                        ],
                        "premium": false,
                        "banned": false,
                        "verified": false,
                        "signedUp": api.accounts.get("admin").unwrap().signed_up,
                        "lastUsed": api.accounts.get("admin").unwrap().last_used,
                    },
                },
                {"platform": "kick", "userId": "absent", "account": null},
            ],
        })
    );
}

#[tokio::test]
async fn admins_see_the_10_newest_connected_devices() {
    let (address, api) = start_api(None).await;
    let (_, first, _) = streamer(&api);
    let second = create_account(&api, "2", "Other", "other").moblin_cloud_key;
    let third = create_account(&api, "3", "Third", "third").moblin_cloud_key;
    create_account(&api, "admin", "Admin", "admin");
    let admin = api.auth.session("admin", 0);
    let mut sockets = Vec::new();
    for (key, device) in [
        (&first, "A"),
        (&second, "A"),
        (&third, "A"),
        (&first, "B"),
        (&second, "B"),
        (&third, "B"),
        (&first, "C"),
        (&second, "C"),
        (&first, "D"),
        (&second, "D"),
        (&first, "E"),
        (&second, "E"),
    ] {
        sockets.push(connect_as(&address, key, device).await);
    }
    drop(sockets.remove(11));
    let devices = || async {
        let stats: Value = json_as(&address, &admin, "/admin/overview").await;
        stats["moblin"]["connected"]
            .as_array()
            .unwrap()
            .iter()
            .map(|moblin| {
                format!(
                    "{} {}",
                    moblin["account"]["id"].as_str().unwrap(),
                    moblin["device"].as_str().unwrap()
                )
            })
            .collect::<Vec<_>>()
    };
    tokio::time::timeout(Duration::from_secs(5), async {
        while devices().await.contains(&"2 Moblin 5".to_string()) {
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
    })
    .await
    .unwrap();
    assert_eq!(
        devices().await,
        [
            "1 Moblin 5",
            "2 Moblin 4",
            "1 Moblin 4",
            "2 Moblin 3",
            "1 Moblin 3",
            "3 Moblin 2",
            "2 Moblin 2",
            "1 Moblin 2",
            "3 Moblin 1",
            "2 Moblin 1",
        ]
    );
}

#[tokio::test]
async fn admins_make_accounts_premium() {
    let (address, api) = start_api(None).await;
    let client = reqwest::Client::new();
    let (session, _, page_id) = streamer(&api);
    create_account(&api, "admin", "Admin", "admin");
    let admin = api.auth.session("admin", 0);
    let search = |session: String, text: &'static str| {
        client
            .get(format!("http://{address}/admin/accounts"))
            .query(&[("search", text)])
            .bearer_auth(session)
            .send()
    };
    let premium = |session: String, id: &'static str, premium: bool| {
        client
            .post(format!("http://{address}/admin/accounts/{id}/premium"))
            .bearer_auth(session)
            .json(&json!({"premium": premium}))
            .send()
    };
    let save_font = |font: &'static str| {
        client
            .post(format!("http://{address}/account/pages/{page_id}/settings"))
            .bearer_auth(&session)
            .json(&json!({"font": font}))
            .send()
    };
    let response = search(session.clone(), "erik").await.unwrap();
    assert_eq!(response.status(), StatusCode::FORBIDDEN);
    let response = premium(session.clone(), "1", true).await.unwrap();
    assert_eq!(response.status(), StatusCode::FORBIDDEN);
    let response = premium(admin.clone(), "2", true).await.unwrap();
    assert_answer(response, StatusCode::NOT_FOUND, "No such account.").await;
    api.database
        .lock()
        .execute("UPDATE accounts SET last_used = 3 WHERE id = '1'", [])
        .unwrap();
    let found: Value = search(admin.clone(), "ERI")
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(
        found,
        json!([{
            "id": "1",
            "name": "erik",
            "handle": "erik",
            "avatar": null,
            "identities": [{"platform": "twitch", "userId": "1", "login": "erik"}],
            "premium": false,
            "banned": false,
            "verified": false,
            "signedUp": api.accounts.get("1").unwrap().signed_up,
            "lastUsed": 3,
        }])
    );
    let found: Value = search(admin.clone(), "admin")
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(found[0]["premium"], false);
    let page = |session: String, offset: u32| {
        client
            .get(format!("http://{address}/admin/accounts"))
            .query(&[("offset", offset)])
            .bearer_auth(session)
            .send()
    };
    let response = page(session.clone(), 0).await.unwrap();
    assert_eq!(response.status(), StatusCode::FORBIDDEN);
    let listed: Value = page(admin.clone(), 0).await.unwrap().json().await.unwrap();
    assert_eq!(listed[0]["handle"], "admin2");
    assert_eq!(listed[1]["handle"], "erik");
    assert_eq!(listed.as_array().unwrap().len(), 2);
    let listed: Value = page(admin.clone(), 1).await.unwrap().json().await.unwrap();
    assert_eq!(listed[0]["handle"], "erik");
    assert_eq!(listed.as_array().unwrap().len(), 1);
    api.database
        .lock()
        .execute_batch("UPDATE accounts SET last_used = signed_up + (id = '1')")
        .unwrap();
    let listed: Value = json_as(&address, &admin, "/admin/accounts?order=lastUsed").await;
    assert_eq!(listed[0]["handle"], "erik");
    let listed: Value = json_as(&address, &admin, "/admin/accounts?order=signedUp").await;
    assert_eq!(listed[0]["handle"], "admin2");
    let response = save_font("handwritten").await.unwrap();
    assert_eq!(response.status(), StatusCode::FORBIDDEN);
    let url = format!("http://{address}/account/pages/{page_id}/events");
    let mut events = Events::open(&client, &url, &session).await;
    let only = |only: &'static str| {
        client
            .get(format!("http://{address}/admin/accounts"))
            .query(&[("only", only)])
            .bearer_auth(&admin)
            .send()
    };
    let listed: Value = only("premium").await.unwrap().json().await.unwrap();
    assert_eq!(listed, json!([]));
    let counts: Value = premium(admin.clone(), "1", true)
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(
        counts,
        json!({"total": 2, "paypal": 0, "stripe": 0, "premium": 1, "verified": 0})
    );
    let listed: Value = only("premium").await.unwrap().json().await.unwrap();
    assert_eq!(listed[0]["id"], "1");
    assert_eq!(listed[0]["premium"], true);
    assert_eq!(listed.as_array().unwrap().len(), 1);
    let listed: Value = only("verified").await.unwrap().json().await.unwrap();
    assert_eq!(listed, json!([]));
    assert_eq!(
        only("banned").await.unwrap().status(),
        StatusCode::BAD_REQUEST
    );
    assert_eq!(events.next().await.0, "account");
    assert_eq!(account_of(&address, &session).await["premium"], true);
    let stats: Value = json_as(&address, &admin, "/admin/overview").await;
    assert_eq!(stats["premium"], Value::Null);
    assert_eq!(stats["accounts"], counts);
    let response = save_font("handwritten").await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(events.next().await.0, "account");
    let counts: Value = premium(admin.clone(), "1", false)
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(counts["premium"], 0);
    let listed: Value = only("premium").await.unwrap().json().await.unwrap();
    assert_eq!(listed, json!([]));
    assert_eq!(events.next().await.0, "account");
    let account = account_of(&address, &session).await;
    assert_eq!(account["premium"], false);
    assert_eq!(account["settings"]["font"], "handwritten");
    let response = save_font("serif").await.unwrap();
    assert_eq!(response.status(), StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn admins_verify_accounts() {
    let (address, api) = start_api(None).await;
    let client = reqwest::Client::new();
    let (session, _, page_id) = streamer(&api);
    create_account(&api, "admin", "Admin", "admin");
    let admin = api.auth.session("admin", 0);
    let verify = |session: String, id: &'static str, verified: bool| {
        client
            .post(format!("http://{address}/admin/accounts/{id}/verified"))
            .bearer_auth(session)
            .json(&json!({"verified": verified}))
            .send()
    };
    let stats = || async { json_as(&address, &admin, "/admin/overview").await };
    let response = post_as(
        &address,
        &session,
        &format!("/account/pages/{page_id}/places"),
        &json!({"latitude": -33.87, "longitude": 151.21, "name": "Sydney"}),
    )
    .await;
    assert_eq!(response.status(), StatusCode::OK);
    api.places.show(&page_id);
    let response = verify(session.clone(), "1", true).await.unwrap();
    assert_eq!(response.status(), StatusCode::FORBIDDEN);
    let response = verify(admin.clone(), "2", true).await.unwrap();
    assert_answer(response, StatusCode::NOT_FOUND, "No such account.").await;
    let page = format!("/pages/{page_id}");
    let only_verified = "/places/tiles/0/0/0?verified=true";
    let (_, world) = get_json(&address, only_verified).await;
    assert_eq!(world["places"], json!([]));
    assert_eq!(get_json(&address, &page).await.1["verified"], false);
    assert_eq!(account_of(&address, &session).await["verified"], false);
    let url = format!("http://{address}/account/pages/{page_id}/events");
    let mut events = Events::open(&client, &url, &session).await;
    let counts: Value = verify(admin.clone(), "1", true)
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(counts["verified"], 1);
    let listed: Value = json_as(&address, &admin, "/admin/accounts?only=verified").await;
    assert_eq!(listed.as_array().unwrap().len(), 1);
    assert_eq!(listed[0]["id"], "1");
    assert_eq!(listed[0]["verified"], true);
    assert_eq!(events.next().await.0, "account");
    assert_eq!(get_json(&address, &page).await.1["verified"], true);
    assert_eq!(account_of(&address, &session).await["verified"], true);
    let (_, world) = get_json(&address, "/places/tiles/0/0/0").await;
    assert_eq!(world["streamers"][&page_id]["verified"], true);
    let (_, world) = get_json(&address, only_verified).await;
    assert_eq!(world["places"][0]["name"], "Sydney");
    let (_, latest) = get_json(
        &address,
        "/places/latest?west=-180&south=-85&east=180&north=85&verified=true",
    )
    .await;
    assert_eq!(latest["latest"][0]["name"], "Sydney");
    let (_, found) = get_json(&address, "/places/streamers?prefix=eri").await;
    assert_eq!(found["streamers"][0]["verified"], true);
    let stats_now = stats().await;
    assert_eq!(stats_now["verified"], Value::Null);
    assert_eq!(stats_now["accounts"], counts);
    let response = post_as(
        &address,
        &session,
        "/account/names",
        &json!({"handle": "traveler", "displayName": "Traveler"}),
    )
    .await;
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(get_json(&address, &page).await.1["verified"], true);
    let counts: Value = verify(admin.clone(), "1", false)
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(counts["verified"], 0);
    let listed: Value = json_as(&address, &admin, "/admin/accounts?only=verified").await;
    assert_eq!(listed, json!([]));
    assert_eq!(get_json(&address, &page).await.1["verified"], false);
    assert_eq!(account_of(&address, &session).await["verified"], false);
    assert_eq!(stats().await["accounts"]["verified"], 0);
    let (_, world) = get_json(&address, only_verified).await;
    assert_eq!(world["places"], json!([]));
}

#[tokio::test]
async fn admins_ban_accounts_and_lift_the_ban() {
    let (address, api, fake) = start_paid_fake().await;
    let client = reqwest::Client::new();
    let (session, capture_url) = paypal_tip_order_in(&address, &api, "USD").await;
    let account = api.accounts.get("1").unwrap();
    let (key, page_id) = (account.moblin_cloud_key, account.page_id);
    create_account(&api, "admin", "Admin", "admin");
    let admin = api.auth.session("admin", 0);
    let response = post_as(
        &address,
        &session,
        &format!("/account/pages/{page_id}/places"),
        &json!({"latitude": -33.87, "longitude": 151.21, "name": "Sydney"}),
    )
    .await;
    assert_eq!(response.status(), StatusCode::OK);
    api.places.show(&page_id);
    let ban = |session: String, id: &'static str, banned: bool| {
        client
            .post(format!("http://{address}/admin/accounts/{id}/banned"))
            .bearer_auth(session)
            .json(&json!({"banned": banned}))
            .send()
    };
    let status_of = async |session: &str| get_as(&address, session, "/account").await.status();
    let socket_url = format!("ws://{address}/remote-control/streamer/{key}");
    let public = [
        format!("/pages/{page_id}"),
        "/pages/named/erik".to_string(),
        "/pages/twitch/erik".to_string(),
        "/pages/twitch-id/1".to_string(),
        format!("/pages/{page_id}/places"),
    ];
    let pinned = async || {
        let (_, world) = get_json(&address, "/places/tiles/0/0/0").await;
        world["places"].as_array().unwrap().len()
    };
    let mut socket = connect(&address, &key).await;
    assert_eq!(pinned().await, 1);
    let response = ban(session.clone(), "1", true).await.unwrap();
    assert_eq!(response.status(), StatusCode::FORBIDDEN);
    let response = ban(admin.clone(), "2", true).await.unwrap();
    assert_answer(response, StatusCode::NOT_FOUND, "No such account.").await;
    let response = ban(admin.clone(), "admin", true).await.unwrap();
    assert_answer(response, StatusCode::CONFLICT, "An admin can't be banned.").await;
    assert_eq!(status_of(&admin).await, StatusCode::OK);
    let listed: Value = ban(admin.clone(), "1", true)
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(listed[0]["id"], "1");
    assert_eq!(listed[0]["banned"], true);
    assert_eq!(listed.as_array().unwrap().len(), 1);
    tokio::time::timeout(Duration::from_secs(5), async {
        while let Some(Ok(message)) = socket.next().await {
            if message.is_close() {
                break;
            }
        }
    })
    .await
    .unwrap();
    assert!(tokio_tungstenite::connect_async(&socket_url).await.is_err());
    assert_eq!(status_of(&session).await, StatusCode::UNAUTHORIZED);
    for path in &public {
        assert_eq!(
            get_json(&address, path).await.0,
            StatusCode::NOT_FOUND,
            "{path}"
        );
    }
    assert_eq!(pinned().await, 0);
    let response = client.post(&capture_url).send().await.unwrap();
    assert_eq!(response.status(), StatusCode::GONE);
    assert!(!*fake.captured.lock().unwrap());
    let response = client
        .post(format!("http://{address}/pages/{page_id}/tips/orders"))
        .json(&json!({"amount": 700, "user": "Viewer"}))
        .send()
        .await
        .unwrap();
    assert!(response.status().is_client_error() || response.status().is_server_error());
    let stats: Value = json_as(&address, &admin, "/admin/overview").await;
    assert_eq!(stats["banned"], listed);
    let listed: Value = ban(admin, "1", false).await.unwrap().json().await.unwrap();
    assert_eq!(listed, json!([]));
    assert_eq!(status_of(&session).await, StatusCode::UNAUTHORIZED);
    let sessions = api.accounts.get("1").unwrap().sessions;
    assert_eq!(
        status_of(&api.auth.session("1", sessions)).await,
        StatusCode::OK
    );
    for path in &public {
        assert_eq!(get_json(&address, path).await.0, StatusCode::OK, "{path}");
    }
    assert_eq!(pinned().await, 1);
    connect(&address, &key).await;
}
