use std::collections::HashMap;

use reqwest::Client;

use super::super::test_utils::*;
use super::*;

const VERIFIER: &str = "a-verifier-only-the-app-knows";
const CALLBACK: &str = "https://app.example/callback";

pub(crate) struct AppFlow {
    pub(crate) client: Client,
    pub(crate) address: String,
    pub(crate) client_id: String,
}

impl AppFlow {
    pub(crate) async fn new(address: &str) -> Self {
        let client = Client::builder()
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .unwrap();
        let response = client
            .post(format!("http://{address}/oauth/register"))
            .json(&json!({"client_name": "App", "redirect_uris": [CALLBACK]}))
            .send()
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::CREATED);
        let registered: Value = response.json().await.unwrap();
        Self {
            client,
            address: address.to_string(),
            client_id: registered["client_id"].as_str().unwrap().to_string(),
        }
    }

    async fn authorize(&self, changes: &[(&str, &str)]) -> reqwest::Response {
        let challenge = challenge_of(VERIFIER);
        let mut query = HashMap::from([
            ("client_id", self.client_id.as_str()),
            ("redirect_uri", CALLBACK),
            ("response_type", "code"),
            ("code_challenge", challenge.as_str()),
            ("code_challenge_method", "S256"),
            ("state", "the state"),
            ("resource", "http://localhost/mcp"),
        ]);
        query.extend(changes.iter().copied());
        self.client
            .get(format!("http://{}/oauth/authorize", self.address))
            .query(&query)
            .send()
            .await
            .unwrap()
    }

    async fn request(&self) -> String {
        location(&self.authorize(&[]).await)
            .strip_prefix("https://cloud.moblin.app/connect/#request=")
            .unwrap()
            .to_string()
    }

    async fn post(&self, path: &str, session: &str, body: Value) -> (StatusCode, Value) {
        let response = self
            .client
            .post(format!("http://{}{path}", self.address))
            .bearer_auth(session)
            .json(&body)
            .send()
            .await
            .unwrap();
        let status = response.status();
        (status, response.json().await.unwrap_or_default())
    }

    async fn answer(&self, session: &str, permissions: Value) -> HashMap<String, String> {
        let (status, answer) = self
            .post(
                "/account/apps/connect",
                session,
                json!({"request": self.request().await, "permissions": permissions}),
            )
            .await;
        assert_eq!(status, StatusCode::OK);
        let url = Url::parse(answer["redirect"].as_str().unwrap()).unwrap();
        assert!(url.as_str().starts_with(CALLBACK));
        url.query_pairs().into_owned().collect()
    }

    async fn token(&self, form: &[(&str, &str)]) -> (StatusCode, Value) {
        let response = self
            .client
            .post(format!("http://{}/oauth/token", self.address))
            .form(form)
            .send()
            .await
            .unwrap();
        assert_eq!(response.headers()["cache-control"], "no-store");
        (response.status(), response.json().await.unwrap())
    }

    async fn trade(&self, code: &str, verifier: &str) -> (StatusCode, Value) {
        self.token(&[
            ("grant_type", "authorization_code"),
            ("code", code),
            ("redirect_uri", CALLBACK),
            ("client_id", &self.client_id),
            ("code_verifier", verifier),
        ])
        .await
    }

    async fn refresh(&self, token: &str) -> (StatusCode, Value) {
        self.token(&[
            ("grant_type", "refresh_token"),
            ("refresh_token", token),
            ("client_id", &self.client_id),
        ])
        .await
    }

    pub(crate) async fn connect(&self, session: &str, permissions: Value) -> Value {
        let answer = self.answer(session, permissions).await;
        let (status, tokens) = self.trade(&answer["code"], VERIFIER).await;
        assert_eq!(status, StatusCode::OK);
        tokens
    }

    async fn mcp_status(&self, token: &str) -> StatusCode {
        self.client
            .post(format!("http://{}/mcp", self.address))
            .bearer_auth(token)
            .header("accept", "application/json, text/event-stream")
            .json(&json!({"jsonrpc": "2.0", "id": 1, "method": "tools/list"}))
            .send()
            .await
            .unwrap()
            .status()
    }
}

fn text<'a>(tokens: &'a Value, key: &str) -> &'a str {
    tokens[key].as_str().unwrap()
}

#[tokio::test]
async fn an_app_finds_the_sign_in_from_a_refused_request() {
    let address = start().await;
    let response = Client::new()
        .post(format!("http://{address}/mcp"))
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
    assert_eq!(
        response.headers()["www-authenticate"],
        "Bearer resource_metadata=\"http://localhost/.well-known/oauth-protected-resource/mcp\""
    );
    let (_, resource) = get_json(&address, "/.well-known/oauth-protected-resource/mcp").await;
    assert_eq!(resource["resource"], "http://localhost/mcp");
    assert_eq!(
        resource["authorization_servers"],
        json!(["http://localhost"])
    );
    let (_, server) = get_json(&address, "/.well-known/oauth-authorization-server").await;
    assert_eq!(server["issuer"], "http://localhost");
    assert_eq!(server["code_challenge_methods_supported"], json!(["S256"]));
}

#[tokio::test]
async fn an_app_connects_and_refreshes() {
    let (address, api) = start_api(None).await;
    let (session, _, _) = streamer(&api);
    let flow = AppFlow::new(&address).await;
    let (status, shown) = flow
        .post(
            "/account/apps/request",
            &session,
            json!({"request": flow.request().await}),
        )
        .await;
    assert_eq!(
        (status, shown),
        (
            StatusCode::OK,
            json!({"name": "App", "address": "app.example", "local": false})
        )
    );
    let answer = flow
        .answer(&session, json!({"remoteControl": "control"}))
        .await;
    assert_eq!(answer["state"], "the state");
    assert_eq!(answer["iss"], "http://localhost");
    let (status, tokens) = flow.trade(&answer["code"], VERIFIER).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(tokens["scope"], "read control");
    assert_eq!(
        flow.mcp_status(text(&tokens, "access_token")).await,
        StatusCode::OK
    );
    let (status, error) = flow.trade(&answer["code"], VERIFIER).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(error["error"], "invalid_grant");
    let (status, tokens) = flow.refresh(text(&tokens, "refresh_token")).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        flow.mcp_status(text(&tokens, "access_token")).await,
        StatusCode::OK
    );
}

#[tokio::test]
async fn a_code_needs_the_verifier_and_a_refusal_gives_none() {
    let (address, api) = start_api(None).await;
    let (session, _, _) = streamer(&api);
    let flow = AppFlow::new(&address).await;
    let answer = flow.answer(&session, json!({})).await;
    let (status, _) = flow.trade(&answer["code"], "another").await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    let answer = flow.answer(&session, Value::Null).await;
    assert_eq!(answer["error"], "access_denied");
    assert!(!answer.contains_key("code"));
}

#[tokio::test]
async fn requests_with_an_unknown_app_or_address_go_nowhere() {
    let address = start().await;
    let flow = AppFlow::new(&address).await;
    for changes in [
        [("client_id", "unknown")],
        [("redirect_uri", "https://evil.example/callback")],
    ] {
        assert_eq!(
            flow.authorize(&changes).await.status(),
            StatusCode::BAD_REQUEST
        );
    }
    for (changes, error) in [
        (("response_type", "token"), "unsupported_response_type"),
        (("code_challenge_method", "plain"), "invalid_request"),
        (("resource", "https://other.example/mcp"), "invalid_target"),
    ] {
        let location = location(&flow.authorize(&[changes]).await);
        assert!(
            location.starts_with(&format!("{CALLBACK}?error={error}&")),
            "{location}"
        );
    }
    let response = flow
        .client
        .post(format!("http://{address}/oauth/register"))
        .json(&json!({"redirect_uris": ["http://evil.example/callback"]}))
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn sessions_and_app_tokens_are_kept_apart() {
    let (address, api) = start_api(None).await;
    let (session, moblin_cloud_key, _) = streamer(&api);
    let flow = AppFlow::new(&address).await;
    let tokens = flow.connect(&session, json!({"editSettings": true})).await;
    let access = text(&tokens, "access_token");
    let refresh = text(&tokens, "refresh_token");
    let request = flow.request().await;
    for token in [
        &session,
        &moblin_cloud_key,
        refresh,
        &request,
        &flow.client_id,
    ] {
        assert_eq!(flow.mcp_status(token).await, StatusCode::UNAUTHORIZED);
    }
    for token in [access, refresh, &request, &flow.client_id] {
        assert_eq!(api.auth.session_of(token), None);
        let (status, _) = flow.post("/account/key", token, json!({})).await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);
    }
}

#[tokio::test]
async fn an_old_access_token_is_refused() {
    let (address, api) = start_api(None).await;
    let (session, _, _) = streamer(&api);
    let flow = AppFlow::new(&address).await;
    flow.connect(&session, json!({})).await;
    let account = api.accounts.get("1").unwrap();
    let app = api.apps.list(&account).remove(0);
    let old = api
        .auth
        .token_of_app_at(&app.id, crate::deliveries::now() - 3601);
    assert_eq!(flow.mcp_status(&old).await, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn signing_out_everywhere_a_ban_and_deleting_the_account_stop_the_apps() {
    for stop in ["sign-out", "ban", "delete"] {
        let (address, api) = start_api(None).await;
        let (session, _, _) = streamer(&api);
        let flow = AppFlow::new(&address).await;
        let tokens = flow.connect(&session, json!({})).await;
        let access = text(&tokens, "access_token");
        assert_eq!(flow.mcp_status(access).await, StatusCode::OK);
        match stop {
            "sign-out" => {
                api.accounts.sign_out("1").unwrap();
            }
            "ban" => {
                api.accounts.set_banned("1", true).unwrap();
            }
            _ => {
                api.accounts.delete("1").unwrap();
            }
        }
        assert_eq!(flow.mcp_status(access).await, StatusCode::UNAUTHORIZED);
        let (status, _) = flow.refresh(text(&tokens, "refresh_token")).await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
    }
}

#[tokio::test]
async fn a_revoked_app_is_disconnected() {
    for key in ["access_token", "refresh_token"] {
        let (address, api) = start_api(None).await;
        let (session, _, _) = streamer(&api);
        let flow = AppFlow::new(&address).await;
        let tokens = flow.connect(&session, json!({})).await;
        let response = flow
            .client
            .post(format!("http://{address}/oauth/revoke"))
            .form(&[("token", text(&tokens, key))])
            .send()
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(
            flow.mcp_status(text(&tokens, "access_token")).await,
            StatusCode::UNAUTHORIZED
        );
    }
}
