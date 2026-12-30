use reqwest::Client;

use super::super::test_utils::*;
use super::*;

async fn post(address: &str, session: &str, path: &str, body: Value) -> (StatusCode, Value) {
    let response = Client::new()
        .post(format!("http://{address}/account/apps{path}"))
        .bearer_auth(session)
        .json(&body)
        .send()
        .await
        .unwrap();
    let status = response.status();
    (status, response.json().await.unwrap_or_default())
}

#[tokio::test]
async fn an_app_token_is_shown_once_and_can_be_removed() {
    let (address, api) = start_api(None).await;
    let (session, _, _) = streamer(&api);
    let (status, created) = post(
        &address,
        &session,
        "/tokens",
        json!({"name": " LM Studio ", "permissions": {"remoteControl": "control", "goLive": true}}),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(created["url"], "http://localhost/mcp");
    let app = &created["apps"][0];
    assert_eq!(app["name"], "LM Studio");
    assert_eq!(app["address"], Value::Null);
    assert_eq!(
        app["permissions"],
        json!({"remoteControl": "control", "goLive": true, "editSettings": false, "preview": false, "secrets": false, "moderate": false})
    );
    let token = created["token"].as_str().unwrap();
    assert!(api.apps.of_token(token).is_some());
    let listed: Value = Client::new()
        .get(format!("http://{address}/account/apps"))
        .bearer_auth(&session)
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(listed["apps"], created["apps"]);
    assert_eq!(listed["token"], Value::Null);
    let path = format!("/{}/remove", app["id"].as_str().unwrap());
    create_account(&api, "2", "Other", "other");
    post(&address, &api.auth.session("2", 0), &path, json!({})).await;
    assert!(api.apps.of_token(token).is_some());
    let (_, left) = post(&address, &session, &path, json!({})).await;
    assert_eq!(left["apps"], json!([]));
    assert!(api.apps.of_token(token).is_none());
}

#[tokio::test]
async fn an_app_token_needs_a_name() {
    let (address, api) = start_api(None).await;
    let (session, _, _) = streamer(&api);
    for name in ["", "  ", "a\nb", &"x".repeat(51)] {
        let (status, _) = post(
            &address,
            &session,
            "/tokens",
            json!({"name": name, "permissions": {}}),
        )
        .await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
    }
}

#[tokio::test]
async fn only_the_account_changes_what_its_app_may_do() {
    let (address, api) = start_api(None).await;
    let (session, _, _) = streamer(&api);
    create_account(&api, "2", "Other", "other");
    let (_, created) = post(
        &address,
        &session,
        "/tokens",
        json!({"name": "LM Studio", "permissions": {"remoteControl": "view"}}),
    )
    .await;
    let token = created["token"].as_str().unwrap();
    let path = format!(
        "/{}/permissions",
        created["apps"][0]["id"].as_str().unwrap()
    );
    let live =
        json!({"remoteControl": "control", "goLive": true, "secrets": true, "moderate": false});
    let (status, _) = post(&address, &api.auth.session("2", 0), &path, live.clone()).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    let (status, _) = post(&address, token, &path, live.clone()).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    assert!(!api.apps.of_token(token).unwrap().permissions.go_live);
    let (_, changed) = post(&address, &session, &path, live).await;
    assert_eq!(
        changed["apps"][0]["permissions"],
        json!({"remoteControl": "control", "goLive": true, "editSettings": false, "preview": false, "secrets": true, "moderate": false})
    );
    post(&address, &session, &path, json!({})).await;
    assert_eq!(
        api.apps.of_token(token).unwrap().permissions,
        Permissions::default()
    );
}
