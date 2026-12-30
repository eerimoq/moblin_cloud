use std::collections::HashMap;
use std::fmt::Display;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use anyhow::Result;
use axum::http::StatusCode;
use futures_util::{SinkExt, StreamExt};
use serde::Serialize;
use serde_json::{Value, json};
use tokio::time::timeout;
use tokio_tungstenite::tungstenite::Message;

use super::*;
use crate::access::SignInAccess;
use crate::accounts::{Account, Accounts, Assistant, Identity};
use crate::apps::Apps;
use crate::auth::{Auth, GoogleApp, KickApp, OAuthApp};
use crate::auto_clips::AutoClips;
use crate::counters::Counters;
use crate::cpu::Cpu;
use crate::database::Database;
use crate::deliveries::Deliveries;
use crate::live::Live;
use crate::pages::Pages;
use crate::payments::{DEADLINE, Orders};
use crate::paypal::PayPal;
use crate::places::Places;
use crate::remote_control::Streamers;
use crate::requests::Requests;
use crate::stripe::Stripe;
use crate::subscribers::Allowances;
use crate::tool_calls::ToolCalls;
use crate::youtube::YouTube;

mod fake_google;
mod fake_kick;
mod fake_paypal;
mod fake_stripe;
mod fake_twitch;
mod fake_youtube;

pub(crate) use fake_google::*;
pub(crate) use fake_kick::*;
pub(crate) use fake_paypal::*;
pub(crate) use fake_stripe::*;
pub(crate) use fake_twitch::*;
pub(crate) use fake_youtube::*;

pub(crate) async fn start() -> String {
    start_api(None).await.0
}

pub(crate) async fn start_api(paypal: Option<PayPal>) -> (String, Arc<Api>) {
    start_api_with(paypal, None, None, None, None).await
}

pub(crate) async fn start_api_with(
    paypal: Option<PayPal>,
    stripe: Option<Stripe>,
    twitch: Option<OAuthApp>,
    kick: Option<KickApp>,
    pages: Option<Pages>,
) -> (String, Arc<Api>) {
    start_api_built(build_api(
        paypal,
        stripe,
        twitch,
        kick,
        pages,
        Duration::ZERO,
    ))
    .await
}

pub(crate) async fn start_api_with_google(
    twitch: Option<OAuthApp>,
    kick: Option<KickApp>,
    google: GoogleApp,
) -> (String, Arc<Api>) {
    let mut api = build_api(None, None, None, None, None, Duration::ZERO);
    api.auth = Auth::new(
        reqwest::Client::new(),
        "http://localhost".to_string(),
        "https://cloud.moblin.app".to_string(),
        twitch,
        kick,
        Some(google),
        Some("secret"),
    )
    .unwrap();
    start_api_built(api).await
}

pub(crate) async fn start_api_lingering(linger: Duration) -> (String, Arc<Api>) {
    start_api_built(build_api(None, None, None, None, None, linger)).await
}

pub(crate) fn build_api(
    paypal: Option<PayPal>,
    stripe: Option<Stripe>,
    twitch: Option<OAuthApp>,
    kick: Option<KickApp>,
    pages: Option<Pages>,
    linger: Duration,
) -> Api {
    let database = Database::temporary();
    let pages = pages.unwrap_or_else(|| Pages::new(database.clone()));
    Api {
        remote_control: Streamers::new(linger),
        pages,
        places: Places::new(database.clone()),
        live: Live::new(database.clone()),
        auto_clips: AutoClips::new(database.clone()),
        paypal,
        stripe,
        youtube: YouTube::new(reqwest::Client::new(), "http://127.0.0.1:9".to_string()),
        orders: Orders::new(database.clone(), DEADLINE),
        allowances: Allowances::new(database.clone()),
        deliveries: Deliveries::new(database.clone()),
        auth: Auth::new(
            reqwest::Client::new(),
            "http://localhost".to_string(),
            "https://cloud.moblin.app".to_string(),
            twitch,
            kick,
            None,
            Some("secret"),
        )
        .unwrap(),
        accounts: Accounts::new(database.clone()),
        apps: Apps::new(database.clone()),
        backups: crate::backups::Backups::new(database.clone()),
        access: SignInAccess::new(database.clone()),
        counters: Counters::new(database.clone()),
        database,
        admins: vec!["twitch:admin".to_string(), "kick:absent".to_string()],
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
    }
}

pub(crate) async fn start_api_built(api: Api) -> (String, Arc<Api>) {
    let api = Arc::new(api);
    tokio::spawn({
        let api = api.clone();
        async move {
            api.deliveries
                .run(&api.remote_control, api.timing.delivery_retry)
                .await
        }
    });
    (serve_local(router(api.clone())).await.to_string(), api)
}

pub(crate) async fn serve_local(router: axum::Router) -> std::net::SocketAddr {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    tokio::spawn(async move { axum::serve(listener, router).await });
    address
}

pub(crate) async fn receive<S>(socket: &mut S) -> Value
where
    S: StreamExt<Item = Result<Message, tokio_tungstenite::tungstenite::Error>> + Unpin,
{
    loop {
        if let Message::Text(text) = socket.next().await.unwrap().unwrap() {
            return serde_json::from_str(&text).unwrap();
        }
    }
}

pub(crate) async fn identify<S>(socket: &mut S, device: &str)
where
    S: StreamExt<Item = Result<Message, tokio_tungstenite::tungstenite::Error>>
        + SinkExt<Message>
        + Unpin,
    <S as futures_util::Sink<Message>>::Error: std::fmt::Debug,
{
    let hello = receive(socket).await;
    assert_eq!(hello["hello"]["apiVersion"], "0.1");
    socket
        .send(Message::text(
            json!({"identify": {"streamerId": device, "authentication": "x"}}).to_string(),
        ))
        .await
        .unwrap();
    assert_eq!(
        receive(socket).await,
        json!({"identified": {"result": {"ok": {}}}})
    );
}

pub(crate) async fn answer<S>(socket: &mut S, request: &Value, data: Value)
where
    S: SinkExt<Message> + Unpin,
    <S as futures_util::Sink<Message>>::Error: std::fmt::Debug,
{
    socket
        .send(Message::text(
            json!({"response": {
                "id": request["request"]["id"],
                "result": {"ok": {}},
                "data": data,
            }})
            .to_string(),
        ))
        .await
        .unwrap();
}

pub(crate) async fn refuse(socket: &mut Socket, request: &Value) {
    socket
        .send(Message::text(
            json!({"response": {"id": request["request"]["id"], "result": {"error": {}}}})
                .to_string(),
        ))
        .await
        .unwrap();
}

pub(crate) async fn send_event(socket: &mut Socket, event: Value) {
    socket
        .send(Message::text(json!({"event": {"data": event}}).to_string()))
        .await
        .unwrap();
}

pub(crate) type Socket =
    tokio_tungstenite::WebSocketStream<tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>>;

pub(crate) async fn connect(address: &str, moblin_cloud_key: &str) -> Socket {
    connect_as(address, moblin_cloud_key, "A").await
}

pub(crate) async fn connect_as(address: &str, moblin_cloud_key: &str, device: &str) -> Socket {
    let (mut socket, _) = tokio_tungstenite::connect_async(format!(
        "ws://{address}/remote-control/streamer/{moblin_cloud_key}"
    ))
    .await
    .unwrap();
    identify(&mut socket, device).await;
    socket
}

pub(crate) async fn start_paid() -> (String, Arc<Api>, Arc<std::sync::Mutex<Option<Value>>>) {
    let (address, api, fake) = start_paid_fake().await;
    (address, api, fake.order)
}

pub(crate) async fn start_paid_fake() -> (String, Arc<Api>, FakePayPal) {
    let (paypal_url, fake) = start_paypal().await;
    let (address, api) = start_api(Some(new_paypal(paypal_url))).await;
    (address, api, fake)
}

pub(crate) async fn start_media() -> (String, Arc<Api>, FakePayPal) {
    let (paypal_url, fake) = start_paypal().await;
    let mut api = build_api(
        Some(new_paypal(paypal_url)),
        None,
        None,
        None,
        None,
        Duration::ZERO,
    );
    api.youtube = start_youtube().await;
    let (address, api) = start_api_built(api).await;
    (address, api, fake)
}

pub(crate) async fn start_clips() -> (String, Arc<Api>) {
    let twitch = start_twitch().await;
    let mut api = build_api(
        None,
        None,
        Some(twitch_app(&twitch)),
        None,
        None,
        Duration::ZERO,
    );
    api.youtube = start_youtube().await;
    start_api_built(api).await
}

pub(crate) async fn ponged(socket: &mut Socket) {
    socket
        .send(Message::text(json!({"ping": {}}).to_string()))
        .await
        .unwrap();
    assert_eq!(receive(socket).await, json!({"pong": {}}));
}

pub(crate) async fn paypal_tip_order_in(
    address: &str,
    api: &Api,
    currency: &str,
) -> (String, String) {
    let (session, _, page_id) = streamer(api);
    connect_paypal(api);
    let client = reqwest::Client::new();
    let response = client
        .post(format!("http://{address}/account/pages/{page_id}/settings"))
        .bearer_auth(&session)
        .json(&json!({"currency": currency, "tips": {"amounts": [500]}}))
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let orders_url = format!("http://{address}/pages/{page_id}/tips/orders");
    let order: Value = client
        .post(&orders_url)
        .json(&json!({"amount": 700, "user": "Viewer"}))
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(order, json!({"orderId": "ORDER1"}));
    (session, format!("{orders_url}/ORDER1/capture"))
}

pub(crate) fn connect_paypal(api: &Api) {
    api.accounts.start_paypal("1", "t".to_string()).unwrap();
    api.accounts
        .connect_paypal("1", "t", "MERCHANT00001".to_string())
        .unwrap();
}

pub(crate) fn moblin_cloud_key_of(account: &Value) -> String {
    account["key"].as_str().unwrap().to_string()
}

pub(crate) fn create_account(api: &Api, id: &str, name: &str, login: &str) -> Account {
    let moblin_cloud_key = api.remote_control.new_moblin_cloud_key();
    let page_id = api.remote_control.new_page_id().unwrap();
    api.accounts
        .signed_in(
            &Identity::twitch(id, name, login),
            id.to_string(),
            page_id,
            moblin_cloud_key,
        )
        .unwrap()
}

pub(crate) fn twitch_assistant(id: &str, login: &str, name: &str) -> Assistant {
    Assistant::new(id.to_string(), login.to_string(), name.to_string())
}

pub(crate) fn add_assistant(api: &Api, id: &str, login: &str, name: &str) {
    api.accounts
        .add_assistant(Platform::Twitch, "1", &twitch_assistant(id, login, name))
        .unwrap();
}

pub(crate) fn streamer(api: &Api) -> (String, String, String) {
    let account = create_account(api, "1", "Erik", "erik");
    (
        api.auth.session("1", 0),
        account.moblin_cloud_key.clone(),
        account.page_id,
    )
}

pub(crate) fn counter(api: &Api, name: &str) -> u64 {
    api.counters
        .all()
        .into_iter()
        .find(|counter| counter.name == name)
        .map_or(0, |counter| counter.total)
}

pub(crate) async fn wait_until_added(api: &Api) {
    for _ in 0..100 {
        if api.deliveries.pending().is_empty() {
            return;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    panic!("still queued");
}

pub(crate) fn location(response: &reqwest::Response) -> String {
    assert_eq!(response.status(), StatusCode::SEE_OTHER);
    response.headers()["location"].to_str().unwrap().to_string()
}

pub(crate) const LINK_VERIFIER: &str = "link-verifier";

pub(crate) struct SignInFlow {
    pub(crate) client: reqwest::Client,
    pub(crate) address: String,
    pub(crate) fake_kick: FakeKick,
}

impl SignInFlow {
    pub(crate) fn new(address: &str, fake_kick: FakeKick) -> Self {
        Self {
            client: reqwest::Client::builder()
                .redirect(reqwest::redirect::Policy::none())
                .build()
                .unwrap(),
            address: address.to_string(),
            fake_kick,
        }
    }

    pub(crate) async fn start(&self, path: &str) -> (HashMap<String, String>, String) {
        let response = self
            .client
            .get(format!("http://{}{path}", self.address))
            .send()
            .await
            .unwrap();
        let cookie = response.headers()["set-cookie"]
            .to_str()
            .unwrap()
            .split(';')
            .next()
            .unwrap()
            .to_string();
        let query: HashMap<_, _> = reqwest::Url::parse(&location(&response))
            .unwrap()
            .query_pairs()
            .into_owned()
            .collect();
        if let Some(challenge) = query.get("code_challenge") {
            *self.fake_kick.challenge.lock().unwrap() = Some(challenge.clone());
        }
        (query, cookie)
    }

    pub(crate) async fn finish(
        &self,
        platform: &str,
        code: &str,
        state: &str,
        cookie: &str,
    ) -> String {
        location(
            &self
                .client
                .get(format!(
                    "http://{}/auth/{platform}/callback?code={code}&state={state}",
                    self.address
                ))
                .header("cookie", cookie)
                .send()
                .await
                .unwrap(),
        )
    }

    pub(crate) async fn sign_in(&self, platform: &str, code: &str) -> String {
        let (query, cookie) = self.start(&format!("/auth/{platform}/login")).await;
        self.finish(platform, code, &query["state"], &cookie).await
    }

    pub(crate) async fn sign_in_with(&self, platform: &str, code: &str, query: &str) -> String {
        let (query, cookie) = self.start(&format!("/auth/{platform}/login?{query}")).await;
        self.finish(platform, code, &query["state"], &cookie).await
    }

    pub(crate) async fn link(&self, platform: &str, code: &str) -> String {
        self.sign_in_with(
            platform,
            code,
            &format!("link={}", crate::auth::challenge_of(LINK_VERIFIER)),
        )
        .await
    }

    pub(crate) async fn exchange(
        &self,
        path: &str,
        code: &str,
        verifier: &str,
    ) -> (StatusCode, String) {
        let response = self
            .client
            .post(format!("http://{}{path}", self.address))
            .json(&json!({"code": code, "verifier": verifier}))
            .send()
            .await
            .unwrap();
        (response.status(), response.text().await.unwrap())
    }
}

pub(crate) fn session_of(dashboard: &str) -> String {
    dashboard
        .strip_prefix("https://cloud.moblin.app/dashboard/#session=")
        .unwrap_or_else(|| panic!("{dashboard}"))
        .to_string()
}

pub(crate) async fn fetch(address: &str, path: &str) -> reqwest::Response {
    reqwest::get(format!("http://{address}{path}"))
        .await
        .unwrap()
}

pub(crate) async fn get_as(address: &str, session: impl Display, path: &str) -> reqwest::Response {
    reqwest::Client::new()
        .get(format!("http://{address}{path}"))
        .bearer_auth(session)
        .send()
        .await
        .unwrap()
}

pub(crate) async fn post_as(
    address: &str,
    session: impl Display,
    path: &str,
    body: impl Serialize,
) -> reqwest::Response {
    reqwest::Client::new()
        .post(format!("http://{address}{path}"))
        .bearer_auth(session)
        .json(&body)
        .send()
        .await
        .unwrap()
}

pub(crate) async fn json_as(address: &str, session: impl Display, path: &str) -> Value {
    get_as(address, session, path).await.json().await.unwrap()
}

pub(crate) async fn assert_answer(response: reqwest::Response, status: StatusCode, text: &str) {
    assert_eq!(
        (response.status(), response.text().await.unwrap().as_str()),
        (status, text)
    );
}

pub(crate) async fn account_of(address: &str, session: &str) -> Value {
    json_as(address, session, "/account").await
}

pub(crate) async fn get_json(address: &str, path: &str) -> (StatusCode, Value) {
    let response = fetch(address, path).await;
    let status = response.status();
    (status, response.json().await.unwrap_or(Value::Null))
}

pub(crate) struct Events {
    pub(crate) response: reqwest::Response,
    buffer: String,
}

impl Events {
    pub(crate) async fn open(client: &reqwest::Client, url: &str, session: &str) -> Self {
        let response = client.get(url).bearer_auth(session).send().await.unwrap();
        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(
            response.headers()["content-type"].to_str().unwrap(),
            "text/event-stream"
        );
        Self {
            response,
            buffer: String::new(),
        }
    }

    pub(crate) async fn next(&mut self) -> (String, Value) {
        loop {
            if let Some(end) = self.buffer.find("\n\n") {
                let block: String = self.buffer.drain(..end + 2).collect();
                let mut name = String::new();
                let mut data = None;
                for line in block.lines() {
                    if let Some(value) = line.strip_prefix("event:") {
                        name = value.trim().to_string();
                    } else if let Some(value) = line.strip_prefix("data:") {
                        data = Some(serde_json::from_str(value.trim()).unwrap());
                    }
                }
                if let Some(data) = data {
                    return (name, data);
                }
                continue;
            }
            let chunk = timeout(Duration::from_secs(5), self.response.chunk())
                .await
                .expect("an event")
                .unwrap()
                .expect("an open stream");
            self.buffer.push_str(std::str::from_utf8(&chunk).unwrap());
        }
    }
}
