use std::sync::{Arc, Mutex};

use axum::http::StatusCode;
use serde_json::{Value, json};

use super::*;
use crate::access::SignInAccess;
use crate::accounts::{Accounts, Identity, Platform};
use crate::api::test_utils::*;
use crate::auth::Auth;
use crate::counters::Counters;
use crate::cpu::Cpu;
use crate::database::Database;
use crate::deliveries::Deliveries;
use crate::pages::Pages;
use crate::payments::{DEADLINE, Orders};
use crate::remote_control::Streamers;
use crate::requests::Requests;
use crate::subscribers::Allowances;
use crate::tool_calls::ToolCalls;

#[tokio::test]
async fn streamers_sign_in_and_manage_their_page() {
    let twitch = start_twitch().await;
    let (address, api) = start_api_with(None, None, Some(twitch_app(&twitch)), None, None).await;
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .unwrap();
    let unconfigured = start().await;
    let response = client
        .get(format!("http://{unconfigured}/auth/twitch/login"))
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::SERVICE_UNAVAILABLE);
    let response = client
        .get(format!("http://{address}/auth/twitch/login"))
        .send()
        .await
        .unwrap();
    let login = location(&response);
    let cookie = response.headers()["set-cookie"]
        .to_str()
        .unwrap()
        .split(';')
        .next()
        .unwrap()
        .to_string();
    assert!(login.starts_with(&format!("{twitch}/authorize?")));
    let state = reqwest::Url::parse(&login)
        .unwrap()
        .query_pairs()
        .find(|(name, _)| name == "state")
        .unwrap()
        .1
        .into_owned();
    assert_eq!(cookie, format!("moblin_sign_in_state={state}"));
    let callback = format!("http://{address}/auth/twitch/callback?code=c&state={state}");
    let page = location(
        &client
            .get(&callback)
            .header("cookie", &cookie)
            .send()
            .await
            .unwrap(),
    );
    let session = page
        .strip_prefix("https://cloud.moblin.app/dashboard/#session=")
        .unwrap()
        .to_string();
    create_account(&api, "1", "One", "one");
    add_assistant(&api, "42", "fortytwo", "42");
    assert!(api.accounts.assists(Platform::Twitch, "42", "1"));
    assert!(!api.accounts.assists(Platform::Twitch, "42", "9"));
    let response = client
        .get(format!("http://{address}/auth/twitch/login"))
        .send()
        .await
        .unwrap();
    let again = reqwest::Url::parse(&location(&response)).unwrap();
    let again_cookie = response.headers()["set-cookie"]
        .to_str()
        .unwrap()
        .split(';')
        .next()
        .unwrap()
        .to_string();
    let again_state = again
        .query_pairs()
        .find(|(name, _)| name == "state")
        .unwrap()
        .1
        .into_owned();
    let again = location(
        &client
            .get(format!(
                "http://{address}/auth/twitch/callback?code=c&state={again_state}"
            ))
            .header("cookie", &again_cookie)
            .send()
            .await
            .unwrap(),
    );
    assert!(
        again.starts_with("https://cloud.moblin.app/dashboard/#session="),
        "{again}"
    );
    assert!(api.accounts.assists(Platform::Twitch, "42", "1"));
    assert_eq!(
        location(
            &client
                .get(&callback)
                .header("cookie", &cookie)
                .send()
                .await
                .unwrap()
        ),
        "https://cloud.moblin.app/dashboard/#signInFailed"
    );
    let response = client
        .get(format!("http://{address}/auth/twitch/login"))
        .send()
        .await
        .unwrap();
    let state = reqwest::Url::parse(&location(&response))
        .unwrap()
        .query_pairs()
        .find(|(name, _)| name == "state")
        .unwrap()
        .1
        .into_owned();
    assert_eq!(
        location(
            &client
                .get(format!(
                    "http://{address}/auth/twitch/callback?code=c&state={state}"
                ))
                .header("cookie", "moblin_sign_in_state=other")
                .send()
                .await
                .unwrap()
        ),
        "https://cloud.moblin.app/dashboard/#signInFailed"
    );
    let response = client
        .get(format!("http://{address}/account"))
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
    let account: Value = client
        .get(format!("http://{address}/account"))
        .bearer_auth(&session)
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    let moblin_cloud_key = moblin_cloud_key_of(&account);
    let page_id = account["settings"]["id"].as_str().unwrap().to_string();
    assert_eq!(page_id.len(), 16);
    assert_eq!(account["name"], "erik");
    assert_eq!(account["avatar"], "https://static-cdn.jtvnw.net/erik.png");
    assert_eq!(
        account["twitch"],
        json!({"login": "erik", "name": "Erik", "avatar": "https://static-cdn.jtvnw.net/erik.png"})
    );
    assert_eq!(account["kick"], Value::Null);
    assert_eq!(account["devices"], json!([]));
    assert_eq!(account["admin"], false);
    assert_eq!(account["premium"], false);
    let settings: Value = client
        .post(format!("http://{address}/account/pages/{page_id}/settings"))
        .bearer_auth(&session)
        .json(&json!({}))
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(settings, account["settings"]);
    let settings: Value = client
        .post(format!("http://{address}/account/pages/{page_id}/settings"))
        .bearer_auth(&session)
        .json(&json!({
            "message": "Thanks for hanging out!",
            "accent": "pink",
        }))
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(settings["message"], "Thanks for hanging out!");
    assert_eq!(settings["accent"], "pink");
    assert_eq!(settings["font"], Value::Null);
    let response = client
        .post(format!("http://{address}/account/pages/{page_id}/settings"))
        .bearer_auth(&session)
        .json(&json!({"accent": "teal"}))
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::BAD_REQUEST);
    let name: Value = client
        .get(format!("http://{address}/pages/twitch/Erik"))
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(name["id"], account["settings"]["id"]);
    let profile: Value = client
        .get(format!(
            "http://{address}/pages/{}",
            name["id"].as_str().unwrap()
        ))
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(
        profile,
        json!({
            "twitch": {
                "name": "Erik",
                "login": "erik",
                "avatar": "https://static-cdn.jtvnw.net/erik.png",
            },
            "kick": null,
            "handle": "erik",
            "name": "erik",
            "avatar": "https://static-cdn.jtvnw.net/erik.png",
            "message": "Thanks for hanging out!",
            "accent": "pink",
            "font": null,
            "image": null,
            "icon": null,
            "map": false,
            "verified": false,
        })
    );
    let response = client
        .get(format!("http://{address}/pages/unknown"))
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
    let response = client
        .get(format!("http://{address}/pages/twitch/other"))
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
    let again: Value = client
        .get(format!("http://{address}/account"))
        .bearer_auth(&session)
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(moblin_cloud_key_of(&again), moblin_cloud_key);
}

fn link_of(account: &str) -> String {
    account
        .strip_prefix("https://cloud.moblin.app/account/#link=")
        .unwrap_or_else(|| panic!("{account}"))
        .to_string()
}

#[tokio::test]
async fn kick_streamers_sign_in_with_pkce() {
    let (kick, fake) = start_kick().await;
    let (address, api) = start_api_with(None, None, None, Some(kick_app(&kick)), None).await;
    let flow = SignInFlow::new(&address, fake.clone());
    let unconfigured = start().await;
    let response = reqwest::Client::new()
        .get(format!("http://{unconfigured}/auth/kick/login"))
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::SERVICE_UNAVAILABLE);
    let (query, cookie) = flow.start("/auth/kick/login").await;
    assert_eq!(query["client_id"], "kid");
    assert_eq!(query["redirect_uri"], "http://localhost/auth/kick/callback");
    assert_eq!(query["scope"], "user:read channel:read");
    assert_eq!(query["code_challenge_method"], "S256");
    assert_eq!(cookie, format!("moblin_sign_in_state={}", query["state"]));
    assert_eq!(
        flow.finish(
            "kick",
            "kick-a",
            &query["state"],
            "moblin_sign_in_state=other"
        )
        .await,
        "https://cloud.moblin.app/dashboard/#signInFailed"
    );
    let session = session_of(&flow.sign_in("kick", "kick-a").await);
    let token = fake.tokens.lock().unwrap().last().unwrap().clone();
    assert_eq!(token["client_id"], "kid");
    assert_eq!(token["client_secret"], "ksecret");
    assert_eq!(token["grant_type"], "authorization_code");
    assert_eq!(token["redirect_uri"], "http://localhost/auth/kick/callback");
    let account = account_of(&address, &session).await;
    assert_eq!(account["name"], "kickerik");
    assert_eq!(account["avatar"], "https://files.kick.com/erik.png");
    assert_eq!(account["twitch"], Value::Null);
    assert_eq!(
        account["kick"],
        json!({"login": "kickerik", "name": "KickErik", "avatar": "https://files.kick.com/erik.png"})
    );
    assert_eq!(account["twitchAssistants"], json!([]));
    assert_eq!(account["assisting"], json!([]));
    let id = account["settings"]["id"].as_str().unwrap().to_string();
    let session_account = api.auth.session_of(&session).unwrap().account;
    assert_ne!(session_account, "123");
    assert_eq!(session_account.len(), 32);
    assert!(session_account.chars().all(|c| c.is_ascii_hexdigit()));
    assert_eq!(api.accounts.get(&session_account).unwrap().page_id, id);
    assert_eq!(api.accounts.get("123"), None);
    let (status, name) = get_json(&address, "/pages/kick/KickErik").await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(name["id"], id);
    let (status, _) = get_json(&address, "/pages/twitch/kickerik").await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    let (_, profile) = get_json(&address, &format!("/pages/{id}")).await;
    assert_eq!(profile["twitch"], Value::Null);
    assert_eq!(profile["kick"]["login"], "kickerik");
    let response = post_as(
        &address,
        &session,
        &format!("/account/pages/{id}/settings"),
        &json!({"subSpins": {"tier1": 1, "tier2": 2, "tier3": 3}}),
    )
    .await;
    assert_eq!(response.status(), StatusCode::OK);
    let (_, spin) = get_json(&address, &format!("/pages/{id}/spin")).await;
    assert_eq!(
        spin["subSpins"],
        json!({"tier1": 1, "tier2": 2, "tier3": 3})
    );
    let response = fetch(&address, &format!("/auth/twitch/login?page={id}")).await;
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
    let response = post_as(
        &address,
        &session,
        "/account/assistants/twitch",
        &json!({"username": "bob"}),
    )
    .await;
    assert_answer(response, StatusCode::CONFLICT, "Link Twitch first.").await;
    let response = post_as(
        &address,
        &session,
        "/account/assistants/youtube",
        &json!({"username": "bob"}),
    )
    .await;
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
    let again = session_of(&flow.sign_in("kick", "kick-a").await);
    assert_eq!(
        api.auth.session_of(&again).unwrap().account,
        session_account
    );
    assert_eq!(account_of(&address, &again).await["settings"]["id"], id);
    assert_eq!(
        flow.sign_in("kick", "unknown").await,
        "https://cloud.moblin.app/dashboard/#signInFailed"
    );
    let other = session_of(&flow.sign_in("kick", "kick-b").await);
    let other = account_of(&address, &other).await;
    assert_eq!(
        other["kick"],
        json!({"login": "other-kick", "name": "other-kick", "avatar": null})
    );
    assert_ne!(other["settings"]["id"], id);
    let account = api.accounts.get(&session_account).unwrap();
    assert_eq!(account.identities[0].admin_key(), "kick:123");
    assert!(!is_admin(&api, &account));
}

#[tokio::test]
async fn only_configured_platforms_are_offered() {
    let (kick, fake) = start_kick().await;
    let (address, api) = start_api_with(None, None, None, Some(kick_app(&kick)), None).await;
    let client = reqwest::Client::new();
    let config: Value = get_json(&address, "/config").await.1;
    assert_eq!(
        config["signIn"],
        json!({"twitch": false, "kick": true, "google": false})
    );
    assert_eq!(config["signInRestricted"], false);
    api.access.set_restricted(true).unwrap();
    let config: Value = get_json(&address, "/config").await.1;
    assert_eq!(config["signInRestricted"], true);
    api.access.set_restricted(false).unwrap();
    let session = session_of(
        &SignInFlow::new(&address, fake)
            .sign_in("kick", "kick-a")
            .await,
    );
    let account = account_of(&address, &session).await;
    let page_id = account["settings"]["id"].as_str().unwrap().to_string();
    let id = api.auth.session_of(&session).unwrap().account;
    api.accounts
        .link(&id, &Identity::twitch("9", "Nine", "nine"))
        .unwrap();
    let response = post_as(
        &address,
        &session,
        &format!("/account/pages/{page_id}/settings"),
        &json!({"subSpins": {"tier1": 1, "tier2": 2, "tier3": 3}}),
    )
    .await;
    assert_eq!(response.status(), StatusCode::OK);
    let sub_spins = || async {
        let spin: Value = get_json(&address, &format!("/pages/{page_id}/spin"))
            .await
            .1;
        spin["subSpins"].clone()
    };
    assert_eq!(sub_spins().await["tier1"], 1);
    let unlink = |platform: &str| {
        client
            .post(format!("http://{address}/account/unlink/{platform}"))
            .bearer_auth(&session)
            .send()
    };
    let response = unlink("kick").await.unwrap();
    assert_answer(
        response,
        StatusCode::CONFLICT,
        "You can't unlink the only way to sign in. Link another platform first.",
    )
    .await;
    api.accounts.unlink(&id, Platform::Kick).unwrap();
    assert_eq!(sub_spins().await, Value::Null);
    assert_eq!(account_of(&address, &session).await["kick"], Value::Null);
    api.accounts
        .link(&id, &Identity::kick("8", "Eight", "eight"))
        .unwrap();
    let response = unlink("twitch").await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
}

#[tokio::test]
async fn linked_platforms_share_one_account() {
    let twitch = start_twitch().await;
    let (kick, fake) = start_kick().await;
    let (address, api) = start_api_with(
        None,
        None,
        Some(twitch_app(&twitch)),
        Some(kick_app(&kick)),
        None,
    )
    .await;
    let flow = SignInFlow::new(&address, fake.clone());
    let client = reqwest::Client::new();
    let session = session_of(&flow.sign_in("twitch", "c").await);
    let account = account_of(&address, &session).await;
    let id = account["settings"]["id"].as_str().unwrap().to_string();
    let moblin_cloud_key = moblin_cloud_key_of(&account);
    let twitch_account = api.auth.session_of(&session).unwrap().account;
    assert_ne!(twitch_account, "42");
    assert_eq!(account["kick"], Value::Null);
    let link = |token: &str, session: &str| {
        client
            .post(format!("http://{address}/account/link"))
            .bearer_auth(session)
            .json(&json!({"token": token, "verifier": LINK_VERIFIER}))
            .send()
    };
    let unlink = |platform: &str, session: &str| {
        client
            .post(format!("http://{address}/account/unlink/{platform}"))
            .bearer_auth(session)
            .send()
    };
    let response = unlink("twitch", &session).await.unwrap();
    assert_answer(
        response,
        StatusCode::CONFLICT,
        "You can't unlink the only way to sign in. Link another platform first.",
    )
    .await;
    let response = unlink("kick", &session).await.unwrap();
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
    let response = unlink("youtube", &session).await.unwrap();
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
    let response = link("garbage", &session).await.unwrap();
    assert_eq!(response.status(), StatusCode::BAD_REQUEST);
    assert_eq!(
        flow.link("kick", "unknown").await,
        "https://cloud.moblin.app/account/#linkFailed"
    );
    let token = link_of(&flow.link("kick", "kick-a").await);
    assert_eq!(
        api.auth.link_of(&token, LINK_VERIFIER).unwrap().user_id,
        "123".to_string()
    );
    assert_eq!(
        api.accounts.get(&twitch_account).unwrap().identities.len(),
        1
    );
    let response = link(&token, "garbage").await.unwrap();
    assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
    for body in [
        json!({"token": token, "verifier": "another-browser"}),
        json!({"token": token, "verifier": ""}),
    ] {
        let response = post_as(&address, &session, "/account/link", &body).await;
        assert_answer(
            response,
            StatusCode::BAD_REQUEST,
            "Linking took too long. Try again.",
        )
        .await;
    }
    assert_eq!(
        api.accounts.get(&twitch_account).unwrap().identities.len(),
        1
    );
    let account: Value = link(&token, &session).await.unwrap().json().await.unwrap();
    assert_eq!(account["twitch"]["login"], "erik");
    assert_eq!(account["kick"]["login"], "kickerik");
    assert_eq!(account["name"], "erik");
    assert_eq!(account["settings"]["id"], id);
    assert_eq!(moblin_cloud_key_of(&account), moblin_cloud_key);
    let kick_session = session_of(&flow.sign_in("kick", "kick-a").await);
    assert_eq!(
        api.auth.session_of(&kick_session).unwrap().account,
        twitch_account
    );
    let account = account_of(&address, &kick_session).await;
    assert_eq!(account["settings"]["id"], id);
    assert_eq!(account["twitch"]["login"], "erik");
    assert_eq!(moblin_cloud_key_of(&account), moblin_cloud_key);
    for path in ["/pages/twitch/erik", "/pages/kick/kickerik"] {
        let (status, name) = get_json(&address, path).await;
        assert_eq!(status, StatusCode::OK, "{path}");
        assert_eq!(name["id"], id, "{path}");
    }
    let (_, profile) = get_json(&address, &format!("/pages/{id}")).await;
    assert_eq!(
        profile["twitch"],
        json!({"login": "erik", "name": "Erik", "avatar": "https://static-cdn.jtvnw.net/erik.png"})
    );
    assert_eq!(
        profile["kick"],
        json!({"login": "kickerik", "name": "KickErik", "avatar": "https://files.kick.com/erik.png"})
    );
    let response = post_as(
        &address,
        &session,
        &format!("/account/pages/{id}/settings"),
        &json!({"subSpins": {"tier1": 1, "tier2": 2, "tier3": 3}}),
    )
    .await;
    assert_eq!(response.status(), StatusCode::OK);
    let (_, spin) = get_json(&address, &format!("/pages/{id}/spin")).await;
    assert_eq!(spin["subSpins"]["tier1"], 1);
    let other = session_of(&flow.sign_in("kick", "kick-b").await);
    let other_account = api.auth.session_of(&other).unwrap().account;
    assert_ne!(other_account, twitch_account);
    let token = link_of(&flow.link("twitch", "c").await);
    let response = link(&token, &other).await.unwrap();
    assert_answer(
        response,
        StatusCode::CONFLICT,
        "This Twitch account already has its own page. Delete it first.",
    )
    .await;
    let token = link_of(&flow.link("kick", "kick-b").await);
    let response = link(&token, &session).await.unwrap();
    assert_answer(
        response,
        StatusCode::CONFLICT,
        "This Kick account already has its own page. Delete it first.",
    )
    .await;
    assert_eq!(
        api.accounts.get(&other_account).unwrap().identities.len(),
        1
    );
    assert_eq!(
        api.accounts.get(&twitch_account).unwrap().identities.len(),
        2
    );
    let account: Value = unlink("twitch", &kick_session)
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(account["twitch"], Value::Null);
    assert_eq!(account["kick"]["login"], "kickerik");
    assert_eq!(account["name"], "erik");
    assert_eq!(account["settings"]["id"], id);
    let (status, _) = get_json(&address, "/pages/twitch/erik").await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    let (_, spin) = get_json(&address, &format!("/pages/{id}/spin")).await;
    assert_eq!(spin["subSpins"]["tier1"], 1);
    assert_eq!(account_of(&address, &session).await["settings"]["id"], id);
    let fresh = session_of(&flow.sign_in("twitch", "c").await);
    let fresh_account = api.auth.session_of(&fresh).unwrap().account;
    assert_ne!(fresh_account, twitch_account);
    assert_ne!(account_of(&address, &fresh).await["settings"]["id"], id);
    let (status, name) = get_json(&address, "/pages/twitch/erik").await;
    assert_eq!(status, StatusCode::OK);
    assert_ne!(name["id"], id);
}

#[tokio::test]
async fn sessions_of_twitch_user_ids_keep_working() {
    let twitch = start_twitch().await;
    let path = crate::database::tests::temporary_path("twitch-user-id-sessions");
    let database = Database::open(&path).unwrap();
    database
        .lock()
        .execute_batch(
            "INSERT INTO accounts (id, page_id, moblin_key, sessions) VALUES
                 ('0123456789abcdef0123456789abcdef', 'oldpage', 'k', 3);
             INSERT INTO identities (platform, user_id, account, login, name) VALUES
                 ('twitch', '42', '0123456789abcdef0123456789abcdef', 'erik', 'Old Erik');
             INSERT INTO pages (id, settings) VALUES ('oldpage', '{\"message\":\"Old\"}');
             INSERT INTO twitch_assistants (broadcaster, assistant, login, name) VALUES ('7', '42', 'erik', 'Erik');",
        )
        .unwrap();
    drop(database);
    let database = Database::open(&path).unwrap();
    let api = Arc::new(Api {
        remote_control: Streamers::new(std::time::Duration::ZERO),
        pages: Pages::new(database.clone()),
        places: crate::places::Places::new(database.clone()),
        live: crate::live::Live::new(database.clone()),
        auto_clips: crate::auto_clips::AutoClips::new(database.clone()),
        paypal: None,
        stripe: None,
        youtube: crate::youtube::YouTube::new(
            reqwest::Client::new(),
            "http://127.0.0.1:9".to_string(),
        ),
        orders: Orders::new(database.clone(), DEADLINE),
        allowances: Allowances::new(database.clone()),
        deliveries: Deliveries::new(database.clone()),
        auth: Auth::new(
            reqwest::Client::new(),
            "http://localhost".to_string(),
            "https://cloud.moblin.app".to_string(),
            Some(twitch_app(&twitch)),
            None,
            None,
            Some("secret"),
        )
        .unwrap(),
        accounts: Accounts::new(database.clone()),
        apps: crate::apps::Apps::new(database.clone()),
        backups: crate::backups::Backups::new(database.clone()),
        access: SignInAccess::new(database.clone()),
        counters: Counters::new(database.clone()),
        database,
        admins: vec!["twitch:42".to_string()],
        twitch_extension_client_id: None,
        started: 0,
        tests: Mutex::default(),
        lookups: Mutex::default(),
        tool_calls: Mutex::default(),
        page_turns: Mutex::default(),
        restores: Mutex::default(),
        kick_thumbnails: Mutex::default(),
        requests: Requests::default(),
        tool_call_counts: ToolCalls::default(),
        cpu: Cpu::new(),
        stopping: tokio::sync::watch::channel(false).0,
        timing: Timing::default(),
    });
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = format!("127.0.0.1:{}", listener.local_addr().unwrap().port());
    tokio::spawn({
        let api = api.clone();
        async move { axum::serve(listener, router(api)).await }
    });
    assert_eq!(api.accounts.get("42"), None);
    let id = api
        .accounts
        .account_of_identity(Platform::Twitch, "42")
        .unwrap();
    assert_eq!(id.len(), 32);
    let old_session = api.auth.session("42", 3);
    let account = account_of(&address, &old_session).await;
    assert_eq!(account["settings"]["id"], "oldpage");
    assert_eq!(account["twitch"]["login"], "erik");
    assert_eq!(account["admin"], true);
    let response = get_as(&address, api.auth.session("42", 2), "/account").await;
    assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
    create_account(&api, "7", "Streamer", "streamer");
    assert_eq!(
        account_of(&address, &old_session).await["assisting"][0]["login"],
        "streamer"
    );
    let flow = SignInFlow::new(&address, FakeKick::default());
    let session = session_of(&flow.sign_in("twitch", "c").await);
    assert_eq!(api.auth.session_of(&session).unwrap().account, id);
    let account = account_of(&address, &session).await;
    assert_eq!(account["settings"]["id"], "oldpage");
    assert_eq!(account["settings"]["message"], "Old");
    assert_eq!(account["name"], "erik");
    assert_eq!(moblin_cloud_key_of(&account), "k");
    assert_eq!(account["admin"], true);
    let (_, name) = get_json(&address, "/pages/twitch/erik").await;
    assert_eq!(name["id"], "oldpage");
    crate::database::tests::remove(&path);
}

#[tokio::test]
async fn terminals_sign_in_through_a_loopback_redirect() {
    let twitch = start_twitch().await;
    let (kick, fake) = start_kick().await;
    let (address, _) = start_api_with(
        None,
        None,
        Some(twitch_app(&twitch)),
        Some(kick_app(&kick)),
        None,
    )
    .await;
    let flow = SignInFlow::new(&address, fake);
    let challenge = crate::auth::challenge_of("verifier");
    let exchange =
        async |code: &str, verifier: &str| flow.exchange("/auth/session", code, verifier).await;
    let (query, cookie) = flow
        .start(&format!(
            "/auth/twitch/login?port=1234&challenge={challenge}"
        ))
        .await;
    let terminal = flow.finish("twitch", "c", &query["state"], &cookie).await;
    let code = terminal
        .strip_prefix("http://127.0.0.1:1234/?code=")
        .unwrap_or_else(|| panic!("{terminal}"));
    assert_eq!(
        exchange(code, "other").await,
        (
            StatusCode::BAD_REQUEST,
            "Signing in failed. Try again.".to_string()
        )
    );
    assert_eq!(exchange(code, "verifier").await.0, StatusCode::BAD_REQUEST);
    let (query, cookie) = flow
        .start(&format!(
            "/auth/twitch/login?port=1234&challenge={challenge}"
        ))
        .await;
    let terminal = flow.finish("twitch", "c", &query["state"], &cookie).await;
    let code = terminal
        .strip_prefix("http://127.0.0.1:1234/?code=")
        .unwrap();
    let (status, body) = exchange(code, "verifier").await;
    assert_eq!(status, StatusCode::OK);
    let session = serde_json::from_str::<Value>(&body).unwrap()["session"]
        .as_str()
        .unwrap()
        .to_string();
    let twitch_account = account_of(&address, &session).await;
    assert!(twitch_account["twitch"].is_object());
    assert_eq!(exchange(code, "verifier").await.0, StatusCode::BAD_REQUEST);
    let (query, cookie) = flow
        .start(&format!("/auth/kick/login?port=4321&challenge={challenge}"))
        .await;
    let terminal = flow
        .finish("kick", "kick-a", &query["state"], &cookie)
        .await;
    let code = terminal
        .strip_prefix("http://127.0.0.1:4321/?code=")
        .unwrap();
    let (_, body) = exchange(code, "verifier").await;
    let session = serde_json::from_str::<Value>(&body).unwrap()["session"]
        .as_str()
        .unwrap()
        .to_string();
    assert_eq!(
        account_of(&address, &session).await["kick"]["login"],
        "kickerik"
    );
    let (query, cookie) = flow
        .start(&format!("/auth/kick/login?port=4321&challenge={challenge}"))
        .await;
    assert_eq!(
        flow.finish("kick", "unknown", &query["state"], &cookie)
            .await,
        "http://127.0.0.1:4321/?signInFailed"
    );
    let (query, _) = flow
        .start(&format!(
            "/auth/twitch/login?port=1234&challenge={challenge}"
        ))
        .await;
    assert_eq!(
        flow.finish("twitch", "c", &query["state"], "moblin_sign_in_state=other")
            .await,
        "https://cloud.moblin.app/dashboard/#signInFailed"
    );
    let id = twitch_account["settings"]["id"].as_str().unwrap();
    for path in [
        format!("/auth/twitch/login?port=1&challenge={challenge}&page={id}"),
        format!("/auth/twitch/login?port=1&challenge={challenge}&link={challenge}"),
        format!("/auth/twitch/login?challenge={challenge}&link={challenge}"),
        "/auth/twitch/login?link=1".to_string(),
        "/auth/twitch/login?port=1".to_string(),
        format!("/auth/twitch/login?challenge={challenge}"),
        "/auth/twitch/login?port=1&challenge=short".to_string(),
    ] {
        let response = flow
            .client
            .get(format!("http://{address}{path}"))
            .send()
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::BAD_REQUEST, "{path}");
    }
}

#[tokio::test]
async fn only_allowed_accounts_sign_in_while_restricted() {
    let twitch = start_twitch().await;
    let (kick, fake) = start_kick().await;
    let (address, api) = start_api_with(
        None,
        None,
        Some(twitch_app(&twitch)),
        Some(kick_app(&kick)),
        None,
    )
    .await;
    let flow = SignInFlow::new(&address, fake);
    let admin_page = create_account(&api, "admin", "Admin", "admin").page_id;
    let admin = api.auth.session("admin", 0);
    create_account(&api, "premium", "Premium", "premium");
    let premium = api.auth.session("premium", 0);
    let kicker = session_of(&flow.sign_in("kick", "kick-a").await);
    let post = async |path: &str, session: &str, body: Value| {
        let response = post_as(&address, session, path, &body).await;
        let status = response.status();
        let text = response.text().await.unwrap();
        (
            status,
            serde_json::from_str(&text).unwrap_or(Value::String(text)),
        )
    };
    let status_of = async |session: &str| get_as(&address, session, "/account").await.status();
    let users = |people: &Value| {
        people
            .as_array()
            .unwrap()
            .iter()
            .map(|person| {
                format!(
                    "{}:{}",
                    person["platform"].as_str().unwrap(),
                    person["userId"].as_str().unwrap()
                )
            })
            .collect::<Vec<_>>()
    };
    let allowed_users = |groups: &Value| {
        groups
            .as_array()
            .unwrap()
            .iter()
            .flat_map(users)
            .collect::<Vec<_>>()
    };
    let restrict = json!({"restricted": true});
    assert_eq!(
        post("/admin/sign-in", &kicker, restrict.clone()).await.0,
        StatusCode::FORBIDDEN
    );
    assert_eq!(
        post("/admin/sign-in/allowed/twitch/42", &kicker, Value::Null)
            .await
            .0,
        StatusCode::FORBIDDEN
    );
    let (status, state) = post("/admin/sign-in", &admin, restrict).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(state["restricted"], true);
    let mut allowed = allowed_users(&state["allowed"]);
    allowed.sort();
    assert_eq!(allowed, ["kick:123", "twitch:admin", "twitch:premium"]);
    assert_eq!(state["requests"], json!([]));
    assert_eq!(status_of(&kicker).await, StatusCode::OK);
    assert_eq!(status_of(&premium).await, StatusCode::OK);
    let (status, _) = post(
        "/admin/sign-in/allowed/twitch/premium/remove",
        &admin,
        Value::Null,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(status_of(&premium).await, StatusCode::UNAUTHORIZED);
    assert_eq!(
        flow.sign_in("twitch", "c").await,
        "https://cloud.moblin.app/dashboard/#signInRefused"
    );
    assert_eq!(
        api.accounts.account_of_identity(Platform::Twitch, "42"),
        None
    );
    let challenge = crate::auth::challenge_of("verifier");
    let (query, cookie) = flow
        .start(&format!(
            "/auth/twitch/login?port=1234&challenge={challenge}"
        ))
        .await;
    assert_eq!(
        flow.finish("twitch", "c", &query["state"], &cookie).await,
        "http://127.0.0.1:1234/?signInRefused"
    );
    let (query, cookie) = flow
        .start(&format!("/auth/twitch/login?page={admin_page}"))
        .await;
    assert!(
        flow.finish("twitch", "c", &query["state"], &cookie)
            .await
            .starts_with("https://cloud.moblin.app/twitch/admin#viewer=")
    );
    let requests = api.access.state().requests;
    assert_eq!(requests.len(), 1);
    assert_eq!(
        (requests[0].user_id.as_str(), requests[0].login.as_str()),
        ("42", "erik")
    );
    for path in [
        "/admin/sign-in/allowed/twitch/nobody",
        "/admin/sign-in/allowed/youtube/42",
    ] {
        assert_eq!(
            post(path, &admin, Value::Null).await.0,
            StatusCode::NOT_FOUND,
            "{path}"
        );
    }
    let (status, state) = post("/admin/sign-in/allowed/twitch/42", &admin, Value::Null).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(state["requests"], json!([]));
    assert!(allowed_users(&state["allowed"]).contains(&"twitch:42".to_string()));
    let erik = session_of(&flow.sign_in("twitch", "c").await);
    assert_eq!(status_of(&erik).await, StatusCode::OK);
    post(
        "/admin/sign-in/allowed/twitch/42/remove",
        &admin,
        Value::Null,
    )
    .await;
    assert_eq!(status_of(&erik).await, StatusCode::UNAUTHORIZED);
    assert_eq!(
        flow.sign_in("twitch", "c").await,
        "https://cloud.moblin.app/dashboard/#signInRefused"
    );
    let (status, state) = post(
        "/admin/sign-in/requests/twitch/42/remove",
        &admin,
        Value::Null,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(state["requests"], json!([]));
    post(
        "/admin/sign-in/allowed/twitch/admin/remove",
        &admin,
        Value::Null,
    )
    .await;
    assert_eq!(status_of(&admin).await, StatusCode::OK);
    assert_eq!(
        post("/admin/sign-in", &admin, json!({"restricted": false}))
            .await
            .0,
        StatusCode::OK
    );
    assert_eq!(status_of(&erik).await, StatusCode::OK);
    assert_eq!(status_of(&premium).await, StatusCode::OK);
}

#[tokio::test]
async fn moblins_sign_in_for_their_moblin_cloud_key() {
    let twitch = start_twitch().await;
    let (kick, fake) = start_kick().await;
    let (address, api) = start_api_with(
        None,
        None,
        Some(twitch_app(&twitch)),
        Some(kick_app(&kick)),
        None,
    )
    .await;
    let flow = SignInFlow::new(&address, fake);
    let challenge = crate::auth::challenge_of("verifier");
    let finish = async |platform: &str, platform_code: &str| {
        flow.sign_in_with(
            platform,
            platform_code,
            &format!("app=moblin&challenge={challenge}"),
        )
        .await
    };
    let code = async |platform: &str, platform_code: &str| {
        let moblin = finish(platform, platform_code).await;
        moblin
            .strip_prefix("moblin-cloud://sign-in?code=")
            .unwrap_or_else(|| panic!("{moblin}"))
            .to_string()
    };
    let account = account_of(&address, &session_of(&flow.sign_in("twitch", "c").await)).await;
    for (path, force_verify) in [
        (
            format!("/auth/twitch/login?app=moblin&challenge={challenge}"),
            Some("true"),
        ),
        (
            format!("/auth/twitch/login?port=1234&challenge={challenge}"),
            None,
        ),
        ("/auth/twitch/login".to_string(), None),
    ] {
        let (query, _) = flow.start(&path).await;
        assert_eq!(
            query.get("force_verify").map(String::as_str),
            force_verify,
            "{path}"
        );
    }
    let moblin = code("twitch", "c").await;
    assert_eq!(
        flow.exchange("/auth/moblin", &moblin, "other").await,
        (
            StatusCode::BAD_REQUEST,
            "Signing in failed. Try again.".to_string()
        )
    );
    assert_eq!(
        flow.exchange("/auth/moblin", &moblin, "verifier").await.0,
        StatusCode::BAD_REQUEST
    );
    let moblin = code("twitch", "c").await;
    assert_eq!(
        flow.exchange("/auth/session", &moblin, "verifier").await.0,
        StatusCode::BAD_REQUEST
    );
    let moblin = code("twitch", "c").await;
    let (status, body) = flow.exchange("/auth/moblin", &moblin, "verifier").await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        serde_json::from_str::<Value>(&body).unwrap(),
        json!({"key": moblin_cloud_key_of(&account)})
    );
    assert_eq!(
        flow.exchange("/auth/moblin", &moblin, "verifier").await.0,
        StatusCode::BAD_REQUEST
    );
    let terminal = flow
        .sign_in_with("twitch", "c", &format!("port=1234&challenge={challenge}"))
        .await;
    let terminal = terminal
        .strip_prefix("http://127.0.0.1:1234/?code=")
        .unwrap();
    assert_eq!(
        flow.exchange("/auth/moblin", terminal, "verifier").await.0,
        StatusCode::BAD_REQUEST
    );
    let moblin = code("kick", "kick-a").await;
    let (status, body) = flow.exchange("/auth/moblin", &moblin, "verifier").await;
    assert_eq!(status, StatusCode::OK);
    let kick_id = api
        .accounts
        .account_of_identity(Platform::Kick, "123")
        .unwrap();
    assert_eq!(
        serde_json::from_str::<Value>(&body).unwrap(),
        json!({"key": api.accounts.get(&kick_id).unwrap().moblin_cloud_key})
    );
    assert_eq!(
        finish("kick", "unknown").await,
        "moblin-cloud://sign-in?signInFailed"
    );
    let moblin = code("twitch", "c").await;
    let id = api
        .accounts
        .account_of_identity(Platform::Twitch, "42")
        .unwrap();
    api.accounts.set_banned(&id, true).unwrap();
    assert_eq!(
        flow.exchange("/auth/moblin", &moblin, "verifier").await.0,
        StatusCode::BAD_REQUEST
    );
    assert_eq!(
        finish("twitch", "c").await,
        "moblin-cloud://sign-in?signInBanned"
    );
    api.accounts.set_banned(&id, false).unwrap();
    let page_id = account["settings"]["id"].as_str().unwrap();
    for path in [
        "/auth/twitch/login?app=moblin".to_string(),
        "/auth/twitch/login?app=moblin&challenge=short".to_string(),
        format!("/auth/twitch/login?app=other&challenge={challenge}"),
        format!("/auth/twitch/login?app=moblin&port=1&challenge={challenge}"),
        format!("/auth/twitch/login?app=moblin&challenge={challenge}&page={page_id}"),
        format!("/auth/twitch/login?app=moblin&challenge={challenge}&link={challenge}"),
    ] {
        assert_eq!(
            fetch(&address, &path).await.status(),
            StatusCode::BAD_REQUEST,
            "{path}"
        );
    }
}

#[tokio::test]
async fn banned_accounts_are_told_so_when_they_sign_in() {
    let twitch = start_twitch().await;
    let (kick, fake) = start_kick().await;
    let (address, api) = start_api_with(
        None,
        None,
        Some(twitch_app(&twitch)),
        Some(kick_app(&kick)),
        None,
    )
    .await;
    let flow = SignInFlow::new(&address, fake);
    session_of(&flow.sign_in("twitch", "c").await);
    let id = api
        .accounts
        .account_of_identity(Platform::Twitch, "42")
        .unwrap();
    api.accounts.set_banned(&id, true).unwrap();
    assert_eq!(
        flow.sign_in("twitch", "c").await,
        "https://cloud.moblin.app/dashboard/#signInBanned"
    );
    let challenge = crate::auth::challenge_of("verifier");
    let (query, cookie) = flow
        .start(&format!(
            "/auth/twitch/login?port=1234&challenge={challenge}"
        ))
        .await;
    assert_eq!(
        flow.finish("twitch", "c", &query["state"], &cookie).await,
        "http://127.0.0.1:1234/?signInBanned"
    );
    assert_eq!(api.access.state().requests, []);
    api.accounts.set_banned(&id, false).unwrap();
    session_of(&flow.sign_in("twitch", "c").await);
}

#[tokio::test]
async fn google_streamers_sign_in_showing_only_their_photo() {
    let (google, tokens) = start_google().await;
    let (address, api) = start_api_with_google(None, None, google).await;
    let flow = SignInFlow::new(&address, FakeKick::default());
    let unconfigured = start().await;
    let response = fetch(&unconfigured, "/auth/google/login").await;
    assert_eq!(response.status(), StatusCode::SERVICE_UNAVAILABLE);
    let config = get_json(&address, "/config").await.1;
    assert_eq!(
        config["signIn"],
        json!({"twitch": false, "kick": false, "google": true})
    );
    let (query, cookie) = flow.start("/auth/google/login").await;
    assert_eq!(query["client_id"], "gid");
    assert_eq!(
        query["redirect_uri"],
        "http://localhost/auth/google/callback"
    );
    assert_eq!(query["scope"], "openid profile");
    assert_eq!(query["prompt"], "select_account");
    assert_eq!(query["code_challenge_method"], "S256");
    let session = session_of(
        &flow
            .finish("google", "google-a", &query["state"], &cookie)
            .await,
    );
    let token = tokens.lock().unwrap().last().unwrap().clone();
    assert_eq!(token["client_id"], "gid");
    assert_eq!(token["client_secret"], "gsecret");
    assert_eq!(
        crate::auth::challenge_of(&token["code_verifier"]),
        query["code_challenge"]
    );
    let account = account_of(&address, &session).await;
    assert_eq!(account["name"], "streamer2");
    assert_eq!(account["handle"], "streamer2");
    assert_eq!(
        account["avatar"],
        "https://lh3.googleusercontent.com/a/erik"
    );
    assert_eq!(
        account["google"],
        json!({"login": "", "name": "Erik Lastname", "avatar": "https://lh3.googleusercontent.com/a/erik"})
    );
    let id = account["settings"]["id"].as_str().unwrap().to_string();
    let (status, profile) = get_json(&address, &format!("/pages/{id}")).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(profile["name"], "streamer2");
    assert_eq!(
        profile["avatar"],
        "https://lh3.googleusercontent.com/a/erik"
    );
    assert_eq!(profile["twitch"], Value::Null);
    assert_eq!(profile["kick"], Value::Null);
    assert_eq!(profile.get("google"), None);
    let stored = api
        .accounts
        .get(&api.auth.session_of(&session).unwrap().account)
        .unwrap();
    assert_eq!(stored.name(), "streamer2");
    assert_eq!(
        stored.avatar(),
        Some("https://lh3.googleusercontent.com/a/erik")
    );
    let other = session_of(&flow.sign_in("google", "google-b").await);
    let other = account_of(&address, &other).await;
    assert_eq!(other["name"], "streamer3");
    assert_eq!(other["avatar"], Value::Null);
    assert_eq!(
        other["google"],
        json!({"login": "", "name": "", "avatar": null})
    );
    for code in ["google-empty", "unknown"] {
        assert_eq!(
            flow.sign_in("google", code).await,
            "https://cloud.moblin.app/dashboard/#signInFailed"
        );
    }
}

#[tokio::test]
async fn google_is_no_channel() {
    let (google, _) = start_google().await;
    let (address, _) = start_api_with_google(None, None, google).await;
    let flow = SignInFlow::new(&address, FakeKick::default());
    let session = session_of(&flow.sign_in("google", "google-a").await);
    let account = account_of(&address, &session).await;
    let id = account["settings"]["id"].as_str().unwrap().to_string();
    let response = fetch(&address, &format!("/auth/google/login?page={id}")).await;
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
    let response = post_as(
        &address,
        &session,
        "/account/assistants/google",
        &json!({"username": "bob"}),
    )
    .await;
    assert_answer(response, StatusCode::NOT_FOUND, "no such platform").await;
    let response = post_as(
        &address,
        &session,
        &format!("/account/pages/{id}/settings"),
        &json!({"subSpins": {"tier1": 1, "tier2": 2, "tier3": 3}}),
    )
    .await;
    assert_eq!(response.status(), StatusCode::OK);
    let (_, spin) = get_json(&address, &format!("/pages/{id}/spin")).await;
    assert_eq!(spin["subSpins"], Value::Null);
}

#[tokio::test]
async fn google_is_linked_beside_kick() {
    let (kick, fake) = start_kick().await;
    let (google, _) = start_google().await;
    let (address, _) = start_api_with_google(None, Some(kick_app(&kick)), google).await;
    let flow = SignInFlow::new(&address, fake);
    let session = session_of(&flow.sign_in("kick", "kick-a").await);
    let id = account_of(&address, &session).await["settings"]["id"].clone();
    let token = link_of(&flow.link("google", "google-a").await);
    let response = post_as(
        &address,
        &session,
        "/account/link",
        &json!({"token": token, "verifier": LINK_VERIFIER}),
    )
    .await;
    assert_eq!(response.status(), StatusCode::OK);
    let google = session_of(&flow.sign_in("google", "google-a").await);
    let account = account_of(&address, &google).await;
    assert_eq!(account["settings"]["id"], id);
    assert_eq!(account["name"], "kickerik");
    assert_eq!(account["avatar"], "https://files.kick.com/erik.png");
    let unlinked = post_as(&address, &google, "/account/unlink/kick", &json!({})).await;
    assert_eq!(unlinked.status(), StatusCode::OK);
    let last = post_as(&address, &google, "/account/unlink/google", &json!({})).await;
    assert_answer(
        last,
        StatusCode::CONFLICT,
        "You can't unlink the only way to sign in. Link another platform first.",
    )
    .await;
}

#[tokio::test]
async fn moblin_signs_in_with_google() {
    let (google, _) = start_google().await;
    let (address, api) = start_api_with_google(None, None, google).await;
    let flow = SignInFlow::new(&address, FakeKick::default());
    let challenge = crate::auth::challenge_of("verifier");
    let returned = flow
        .sign_in_with(
            "google",
            "google-a",
            &format!("app=moblin&challenge={challenge}"),
        )
        .await;
    let code = returned
        .strip_prefix("moblin-cloud://sign-in?code=")
        .unwrap();
    let (status, answer) = flow.exchange("/auth/moblin", code, "verifier").await;
    assert_eq!(status, StatusCode::OK);
    let key = serde_json::from_str::<Value>(&answer).unwrap()["key"].clone();
    assert!(
        api.accounts
            .page_of_moblin_cloud_key(key.as_str().unwrap())
            .is_some()
    );
}
