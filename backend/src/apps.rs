use std::collections::HashMap;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use anyhow::{Context, Result, bail, ensure};
use base64::Engine;
use base64::prelude::BASE64_URL_SAFE_NO_PAD;
use log::warn;
use reqwest::{Client, Url, redirect};
use ring::digest::{SHA256, digest};
use rusqlite::{OptionalExtension, Row, params};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::accounts::{Access, Account};
use crate::database::{Database, query_all};
use crate::deliveries::now;

const CODE_LIFETIME: Duration = Duration::from_secs(60);
const CLIENT_LIFETIME: Duration = Duration::from_secs(600);
const MAX_CODES: usize = 10_000;
const MAX_APPS: usize = 50;
const MAX_METADATA: usize = 10_000;

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Permissions {
    pub remote_control: Access,
    pub go_live: bool,
    pub edit_settings: bool,
    pub preview: bool,
    pub secrets: bool,
    pub moderate: bool,
}

impl Permissions {
    pub fn normalize(self) -> Self {
        Self {
            go_live: self.go_live && self.remote_control == Access::Control,
            preview: self.preview && self.remote_control >= Access::View,
            secrets: self.secrets && self.remote_control >= Access::View,
            moderate: self.moderate && self.remote_control == Access::Control,
            ..self
        }
    }

    pub fn scope(&self) -> String {
        [
            (true, "read"),
            (self.remote_control == Access::View, "view"),
            (self.remote_control == Access::Control, "control"),
            (self.go_live, "go_live"),
            (self.preview, "preview"),
            (self.edit_settings, "edit_settings"),
            (self.secrets, "secrets"),
            (self.moderate, "moderate"),
        ]
        .into_iter()
        .filter_map(|(on, scope)| on.then_some(scope))
        .collect::<Vec<_>>()
        .join(" ")
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct AppClient {
    pub name: String,
    pub redirect_uris: Vec<String>,
}

impl AppClient {
    pub fn new(name: Option<&str>, redirect_uris: Vec<String>) -> Option<Self> {
        let valid = (1..=10).contains(&redirect_uris.len())
            && redirect_uris
                .iter()
                .all(|uri| uri.len() <= 500 && redirect_url(uri).is_some());
        let name: String = name
            .unwrap_or_default()
            .chars()
            .filter(|letter| !letter.is_control())
            .take(50)
            .collect();
        valid.then(|| Self {
            name: Some(name.trim().to_string())
                .filter(|name| !name.is_empty())
                .unwrap_or_else(|| "Unnamed app".to_string()),
            redirect_uris,
        })
    }

    pub fn redirects_to(&self, uri: &str) -> bool {
        let Some(url) = redirect_url(uri) else {
            return false;
        };
        self.redirect_uris.iter().any(|known| {
            known == uri
                || is_loopback(&url)
                    && redirect_url(known)
                        .is_some_and(|mut known| known.set_port(url.port()).is_ok() && known == url)
        })
    }
}

pub fn redirect_url(uri: &str) -> Option<Url> {
    let url = Url::parse(uri).ok()?;
    (url.fragment().is_none()
        && url.username().is_empty()
        && url.password().is_none()
        && (url.scheme() == "https" || is_loopback(&url)))
    .then_some(url)
}

pub fn is_loopback(url: &Url) -> bool {
    url.scheme() == "http"
        && matches!(
            url.host_str(),
            Some("localhost") | Some("127.0.0.1") | Some("[::1]")
        )
}

pub fn is_public(address: IpAddr) -> bool {
    match address {
        IpAddr::V4(address) => is_public_v4(address),
        IpAddr::V6(address) => is_public_v6(address),
    }
}

fn is_public_v4(address: Ipv4Addr) -> bool {
    let [a, b, c, _] = address.octets();
    !(a == 0
        || a == 10
        || a == 127
        || a >= 224
        || (a == 100 && (64..128).contains(&b))
        || (a == 169 && b == 254)
        || (a == 172 && (16..32).contains(&b))
        || (a == 192 && b == 168)
        || (a == 192 && b == 0 && (c == 0 || c == 2))
        || (a == 192 && b == 88 && c == 99)
        || (a == 198 && (b == 18 || b == 19))
        || (a == 198 && b == 51 && c == 100)
        || (a == 203 && b == 0 && c == 113))
}

fn is_public_v6(address: Ipv6Addr) -> bool {
    let [a, b, ..] = address.segments();
    (0x2000..0x4000).contains(&a)
        && a != 0x2002
        && !(a == 0x2001 && (b < 0x200 || b == 0xdb8))
        && !(a == 0x3fff && b < 0x1000)
}

pub fn metadata_url(client_id: &str) -> Option<Url> {
    let url = Url::parse(client_id).ok()?;
    (client_id.len() <= 500
        && url.scheme() == "https"
        && url.port().is_none()
        && url.domain().is_some()
        && url.path() != "/"
        && url.fragment().is_none()
        && url.username().is_empty()
        && url.password().is_none())
    .then_some(url)
}

#[derive(Deserialize)]
struct Metadata {
    client_id: String,
    client_name: Option<String>,
    redirect_uris: Vec<String>,
}

pub fn client_of_metadata(client_id: &str, document: &[u8]) -> Option<AppClient> {
    let metadata: Metadata = serde_json::from_slice(document).ok()?;
    (metadata.client_id == client_id)
        .then(|| AppClient::new(metadata.client_name.as_deref(), metadata.redirect_uris))
        .flatten()
}

async fn fetch_client(client_id: &str, url: Url) -> Result<AppClient> {
    let host = url.domain().context("no host")?;
    let addresses: Vec<SocketAddr> = tokio::net::lookup_host((host, 443)).await?.collect();
    ensure!(
        !addresses.is_empty() && addresses.iter().all(|address| is_public(address.ip())),
        "{host} is not a public address"
    );
    let client = Client::builder()
        .user_agent(concat!(
            env!("CARGO_PKG_NAME"),
            "/",
            env!("CARGO_PKG_VERSION")
        ))
        .redirect(redirect::Policy::none())
        .no_proxy()
        .https_only(true)
        .resolve_to_addrs(host, &addresses)
        .build()?;
    let mut response = client.get(url).send().await?;
    ensure!(
        response.status().is_success(),
        "answered {}",
        response.status()
    );
    let mut document = Vec::new();
    while let Some(chunk) = response.chunk().await? {
        document.extend_from_slice(&chunk);
        if document.len() > MAX_METADATA {
            bail!("the document is too large");
        }
    }
    client_of_metadata(client_id, &document).context("not a client metadata document")
}

#[derive(Clone, Debug, PartialEq)]
pub struct App {
    pub id: String,
    pub account: String,
    pub sessions: u64,
    pub name: String,
    pub address: Option<String>,
    pub permissions: Permissions,
    pub token: bool,
    pub created_at: u64,
    pub last_used: Option<u64>,
}

#[derive(Debug, Default, PartialEq, Serialize)]
pub struct AppStats {
    pub total: u64,
    pub accounts: u64,
    pub recent: u64,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Authorization {
    pub client_id: String,
    pub redirect_uri: String,
    pub challenge: String,
    pub account: String,
    pub sessions: u64,
    pub name: String,
    pub permissions: Permissions,
}

#[derive(Debug, PartialEq)]
pub enum AppError {
    TooMany,
    NotSaved,
}

impl From<rusqlite::Error> for AppError {
    fn from(error: rusqlite::Error) -> Self {
        warn!("failed to save an app: {error:#}");
        Self::NotSaved
    }
}

pub fn hash(secret: &str) -> String {
    BASE64_URL_SAFE_NO_PAD.encode(digest(&SHA256, secret.as_bytes()))
}

const COLUMNS: &str = "id, account, sessions, name, address, control, edit, go_live, token, created_at, last_used, preview, secrets, moderate";

fn app(row: &Row) -> rusqlite::Result<App> {
    Ok(App {
        id: row.get(0)?,
        account: row.get(1)?,
        sessions: row.get(2)?,
        name: row.get(3)?,
        address: row.get(4)?,
        permissions: Permissions {
            remote_control: Access::of(row.get(5)?),
            edit_settings: row.get(6)?,
            go_live: row.get(7)?,
            preview: row.get(11)?,
            secrets: row.get(12)?,
            moderate: row.get(13)?,
        }
        .normalize(),
        token: row.get(8)?,
        created_at: row.get(9)?,
        last_used: row.get(10)?,
    })
}

pub struct NewApp<'a> {
    pub name: &'a str,
    pub client: Option<(&'a str, &'a str)>,
    pub permissions: Permissions,
    pub secret: &'a str,
}

pub struct Apps {
    database: Arc<Database>,
    codes: Mutex<HashMap<String, (Instant, Authorization)>>,
    clients: Mutex<HashMap<String, (Instant, AppClient)>>,
}

impl Apps {
    pub fn new(database: Arc<Database>) -> Self {
        Self {
            database,
            codes: Mutex::default(),
            clients: Mutex::default(),
        }
    }

    pub async fn client(&self, client_id: &str) -> Option<AppClient> {
        let url = metadata_url(client_id)?;
        if let Some((fetched, client)) = self.clients.lock().unwrap().get(client_id)
            && fetched.elapsed() < CLIENT_LIFETIME
        {
            return Some(client.clone());
        }
        let fetched =
            tokio::time::timeout(Duration::from_secs(5), fetch_client(client_id, url)).await;
        let client = match fetched {
            Ok(Ok(client)) => client,
            Ok(Err(error)) => {
                warn!("reading the app at {client_id:?} failed: {error:#}");
                return None;
            }
            Err(_) => {
                warn!("reading the app at {client_id:?} took too long");
                return None;
            }
        };
        let mut clients = self.clients.lock().unwrap();
        if clients.len() >= 1000 {
            clients.clear();
        }
        clients.insert(client_id.to_string(), (Instant::now(), client.clone()));
        Some(client)
    }

    pub fn add_code(&self, code: &str, authorization: Authorization) -> bool {
        let mut codes = self.codes.lock().unwrap();
        codes.retain(|_, (created, _)| created.elapsed() < CODE_LIFETIME);
        if codes.len() >= MAX_CODES {
            return false;
        }
        codes.insert(hash(code), (Instant::now(), authorization));
        true
    }

    pub fn take_code(&self, code: &str) -> Option<Authorization> {
        let (created, authorization) = self.codes.lock().unwrap().remove(&hash(code))?;
        (created.elapsed() < CODE_LIFETIME).then_some(authorization)
    }

    pub fn add(&self, account: &str, sessions: u64, new: NewApp) -> Result<App, AppError> {
        let mut database = self.database.lock();
        let transaction = database.transaction()?;
        transaction.execute(
            "DELETE FROM app_grants WHERE account = ?1 AND sessions != ?2",
            params![account, sessions],
        )?;
        let count: usize = transaction.query_row(
            "SELECT count(*) FROM app_grants WHERE account = ?1",
            [account],
            |row| row.get(0),
        )?;
        if count >= MAX_APPS {
            return Err(AppError::TooMany);
        }
        let app = App {
            id: Uuid::new_v4().to_string(),
            account: account.to_string(),
            sessions,
            name: new.name.to_string(),
            address: new.client.map(|(_, address)| address.to_string()),
            permissions: new.permissions.normalize(),
            token: new.client.is_none(),
            created_at: now(),
            last_used: None,
        };
        transaction
            .execute(
                "INSERT INTO app_grants (id, account, sessions, name, address, control, edit, go_live, token, created_at, client, secret, preview, secrets, moderate)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)",
                params![
                    app.id,
                    app.account,
                    app.sessions,
                    app.name,
                    app.address,
                    app.permissions.remote_control as u8,
                    app.permissions.edit_settings,
                    app.permissions.go_live,
                    app.token,
                    app.created_at,
                    new.client.map(|(client_id, _)| hash(client_id)),
                    hash(new.secret),
                    app.permissions.preview,
                    app.permissions.secrets,
                    app.permissions.moderate,
                ],
            )?;
        transaction.commit()?;
        Ok(app)
    }

    fn find(&self, condition: &str, value: &str) -> Option<App> {
        self.database
            .read()
            .prepare_cached(&format!(
                "SELECT {COLUMNS} FROM app_grants WHERE {condition}"
            ))
            .and_then(|mut statement| statement.query_row([value], app).optional())
            .unwrap_or_else(|error| {
                warn!("failed to read an app: {error:#}");
                None
            })
    }

    pub fn get(&self, id: &str) -> Option<App> {
        self.find("id = ?1 AND NOT token", id)
    }

    pub fn of_token(&self, token: &str) -> Option<App> {
        self.find("secret = ?1 AND token", &hash(token))
    }

    pub fn refresh(
        &self,
        secret: &str,
        client_id: &str,
        new: &str,
    ) -> Result<Option<App>, AppError> {
        let mut database = self.database.lock();
        let transaction = database.transaction()?;
        let secret = hash(secret);
        let found = transaction
            .query_row(
                &format!(
                    "SELECT {COLUMNS}, secret, rotated_at FROM app_grants
                     WHERE (secret = ?1 OR previous = ?1) AND client = ?2 AND NOT token"
                ),
                [&secret, &hash(client_id)],
                |row| {
                    Ok((
                        app(row)?,
                        row.get::<_, String>("secret")?,
                        row.get::<_, u64>("rotated_at")?,
                    ))
                },
            )
            .optional()?;
        let Some((app, current, rotated_at)) = found else {
            return Ok(None);
        };
        if current != secret && rotated_at + 60 < now() {
            transaction.execute("DELETE FROM app_grants WHERE id = ?1", [&app.id])?;
            transaction.commit()?;
            warn!(
                "a used refresh token of app {} of {} came back, disconnected it",
                app.id, app.account
            );
            return Ok(None);
        }
        let rotated_at = if current == secret { now() } else { rotated_at };
        transaction.execute(
            "UPDATE app_grants SET secret = ?2, previous = ?3, rotated_at = ?4 WHERE id = ?1",
            params![app.id, hash(new), secret, rotated_at],
        )?;
        transaction.commit()?;
        Ok(Some(app))
    }

    pub fn used(&self, app: &App) {
        let now = now();
        if app.last_used.is_some_and(|used| now < used + 60) {
            return;
        }
        if let Err(error) = self.database.lock().execute(
            "UPDATE app_grants SET last_used = ?2 WHERE id = ?1",
            params![app.id, now],
        ) {
            warn!("failed to save when app {} was used: {error:#}", app.id);
        }
    }

    pub fn stats(&self) -> AppStats {
        self.database
            .read()
            .query_row(
                "SELECT count(*), count(DISTINCT account), coalesce(sum(last_used >= ?1), 0)
                 FROM app_grants",
                [now().saturating_sub(7 * 24 * 60 * 60)],
                |row| {
                    Ok(AppStats {
                        total: row.get(0)?,
                        accounts: row.get(1)?,
                        recent: row.get(2)?,
                    })
                },
            )
            .unwrap_or_else(|error| {
                warn!("failed to count apps: {error:#}");
                AppStats::default()
            })
    }

    pub fn list(&self, account: &Account) -> Vec<App> {
        query_all(
            &self.database.read(),
            &format!(
                "SELECT {COLUMNS} FROM app_grants WHERE account = ?1 AND sessions = ?2
                 ORDER BY created_at DESC, rowid DESC"
            ),
            params![account.id, account.sessions],
            app,
            "read apps",
        )
    }

    pub fn permit(
        &self,
        account: &str,
        id: &str,
        permissions: Permissions,
    ) -> Result<bool, AppError> {
        let permissions = permissions.normalize();
        self.database
            .lock()
            .execute(
                "UPDATE app_grants SET control = ?3, edit = ?4, go_live = ?5, preview = ?6, secrets = ?7, moderate = ?8
                 WHERE account = ?1 AND id = ?2",
                params![
                    account,
                    id,
                    permissions.remote_control as u8,
                    permissions.edit_settings,
                    permissions.go_live,
                    permissions.preview,
                    permissions.secrets,
                    permissions.moderate
                ],
            )
            .map(|changed| changed > 0)
            .map_err(AppError::from)
    }

    pub fn remove(&self, account: &str, id: &str) -> Result<bool, AppError> {
        self.database
            .lock()
            .execute(
                "DELETE FROM app_grants WHERE account = ?1 AND id = ?2",
                [account, id],
            )
            .map(|removed| removed > 0)
            .map_err(AppError::from)
    }

    pub fn revoke(&self, secret: &str) -> Result<(), AppError> {
        self.database
            .lock()
            .execute(
                "DELETE FROM app_grants WHERE (secret = ?1 OR previous = ?1) AND NOT token",
                [hash(secret)],
            )
            .map(|_| ())
            .map_err(AppError::from)
    }
}

#[cfg(test)]
#[path = "tests/apps.rs"]
mod tests;
