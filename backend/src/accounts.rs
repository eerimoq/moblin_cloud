use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use log::warn;
use rusqlite::{Connection, OptionalExtension, Row, params};
use serde::{Deserialize, Serialize};

use crate::database::{Database, query_all};
use crate::deliveries::now;
use crate::pages::Look;
use crate::places::cell;

#[derive(Clone, Copy, Debug, PartialEq, Hash, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Platform {
    Twitch,
    Kick,
}

impl Platform {
    pub fn user_key(self, user_id: &str) -> String {
        match self {
            Platform::Twitch => user_id.to_string(),
            Platform::Kick => format!("kick:{user_id}"),
        }
    }

    pub fn name(self) -> &'static str {
        match self {
            Platform::Twitch => "twitch",
            Platform::Kick => "kick",
        }
    }

    pub fn title(self) -> &'static str {
        match self {
            Platform::Twitch => "Twitch",
            Platform::Kick => "Kick",
        }
    }

    pub fn parse(name: &str) -> Option<Self> {
        match name {
            "twitch" => Some(Platform::Twitch),
            "kick" => Some(Platform::Kick),
            _ => None,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Identity {
    pub platform: Platform,
    pub user_id: String,
    pub login: String,
    pub name: String,
    pub avatar: Option<String>,
}

impl Identity {
    pub fn admin_key(&self) -> String {
        format!("{}:{}", self.platform.name(), self.user_id)
    }
}

pub fn admin_key_of(value: &str) -> Result<String, String> {
    let value = value.trim();
    if value.is_empty() {
        return Ok(String::new());
    }
    let key = match value.split_once(':') {
        None => format!("twitch:{value}"),
        Some(("twitch" | "kick", _)) => value.to_string(),
        Some(_) => return Err("expected a Twitch user ID, twitch:<ID> or kick:<ID>".to_string()),
    };
    match key.split_once(':') {
        Some((_, "")) => Err("expected a user ID".to_string()),
        _ => Ok(key),
    }
}

const RESERVED_HANDLES: &[&str] = &[
    "404",
    "about",
    "account",
    "accounts",
    "admin",
    "administrator",
    "afreecatv",
    "amazon",
    "api",
    "app",
    "apple",
    "applepay",
    "assets",
    "assistants",
    "auth",
    "belabox",
    "bilibili",
    "billing",
    "blog",
    "bluesky",
    "cards",
    "cashapp",
    "chat",
    "checkout",
    "chzzk",
    "cloud",
    "config",
    "connect",
    "contact",
    "dashboard",
    "device",
    "devices",
    "discord",
    "discover",
    "dlive",
    "docs",
    "donate",
    "douyin",
    "download",
    "effects",
    "embed",
    "explore",
    "facebook",
    "faq",
    "favicon",
    "feedback",
    "github",
    "google",
    "googlepay",
    "help",
    "home",
    "icons",
    "index",
    "instagram",
    "invite",
    "ios",
    "irlpro",
    "kick",
    "klarna",
    "kofi",
    "larix",
    "legal",
    "link",
    "linkedin",
    "live",
    "login",
    "logos",
    "map",
    "mastercard",
    "mastodon",
    "media",
    "meta",
    "microsoft",
    "moblin",
    "moblin_cloud",
    "moblincloud",
    "mod",
    "moderator",
    "monitor",
    "naver",
    "netflix",
    "new",
    "news",
    "niconico",
    "nintendo",
    "null",
    "obs",
    "obsstudio",
    "official",
    "onlyfans",
    "overlay",
    "overview",
    "page",
    "pages",
    "password",
    "patreon",
    "pay",
    "payment",
    "payments",
    "paypal",
    "pinterest",
    "places",
    "playstation",
    "premium",
    "pricing",
    "privacy",
    "profile",
    "reactions",
    "reddit",
    "refund",
    "register",
    "remote",
    "restream",
    "robots",
    "root",
    "rumble",
    "scenes",
    "search",
    "security",
    "settings",
    "shop",
    "signin",
    "signup",
    "sitemap",
    "snapchat",
    "soop",
    "spin",
    "spotify",
    "staff",
    "static",
    "status",
    "steam",
    "store",
    "stream",
    "streamelements",
    "streamer",
    "streamers",
    "streamlabs",
    "streams",
    "stripe",
    "support",
    "swish",
    "system",
    "telegram",
    "terms",
    "threads",
    "tiktok",
    "tip",
    "tips",
    "travels",
    "trovo",
    "twitch",
    "twitter",
    "undefined",
    "user",
    "users",
    "venmo",
    "verify",
    "versions",
    "videos",
    "vimeo",
    "visa",
    "wechat",
    "weibo",
    "whatsapp",
    "wheel",
    "widgets",
    "www",
    "xbox",
    "youtube",
];

pub fn valid_handle(handle: &str) -> bool {
    (3..=25).contains(&handle.len())
        && handle
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'_')
}

pub fn reserved_handle(handle: &str) -> bool {
    RESERVED_HANDLES.contains(&handle)
}

pub fn free_handle(connection: &Connection, login: &str) -> rusqlite::Result<String> {
    let mut base: String = login
        .trim()
        .to_lowercase()
        .chars()
        .map(|letter| {
            if letter.is_ascii_lowercase() || letter.is_ascii_digit() {
                letter
            } else {
                '_'
            }
        })
        .take(25)
        .collect();
    if base.len() < 3 {
        base = "streamer".to_string();
    }
    let mut number = 1;
    loop {
        let handle = if number == 1 {
            base.clone()
        } else {
            let number = number.to_string();
            format!("{}{number}", &base[..base.len().min(25 - number.len())])
        };
        let taken = connection
            .query_row(
                "SELECT 1 FROM accounts WHERE handle = ?1",
                [&handle],
                |_| Ok(()),
            )
            .optional()?;
        if taken.is_none() && !reserved_handle(&handle) {
            return Ok(handle);
        }
        number += 1;
    }
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Account {
    pub id: String,
    pub identities: Vec<Identity>,
    pub page_id: String,
    pub moblin_cloud_key: String,
    pub sessions: u64,
    pub merchant_id: Option<String>,
    pub paypal_tracking_id: Option<String>,
    pub stripe_account_id: Option<String>,
    pub stripe_ready: bool,
    pub premium: bool,
    pub handle: String,
    pub display_name: Option<String>,
    pub banned: bool,
    pub verified: bool,
    pub auto_clips: bool,
}

impl Account {
    pub fn shown_name(&self) -> &str {
        self.display_name.as_deref().unwrap_or(&self.handle)
    }

    pub fn name(&self) -> &str {
        self.identities
            .first()
            .map_or("", |identity| identity.name.as_str())
    }

    pub fn avatar(&self) -> Option<&str> {
        self.identities
            .first()
            .and_then(|identity| identity.avatar.as_deref())
    }

    pub fn identity(&self, platform: Platform) -> Option<&Identity> {
        self.identities
            .iter()
            .find(|identity| identity.platform == platform)
    }

    pub fn twitch(&self) -> Option<&Identity> {
        self.identity(Platform::Twitch)
    }

    pub fn twitch_id(&self) -> Option<&str> {
        self.twitch().map(|twitch| twitch.user_id.as_str())
    }

    pub fn kick(&self) -> Option<&Identity> {
        self.identity(Platform::Kick)
    }

    pub fn kick_id(&self) -> Option<&str> {
        self.kick().map(|kick| kick.user_id.as_str())
    }
}

#[derive(Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountStats {
    pub total: u64,
    pub paypal: u64,
    pub stripe: u64,
    pub premium: u64,
    pub verified: u64,
}

#[derive(Debug, PartialEq)]
pub enum AccountError {
    Unknown,
    Full,
    UnknownAssistant,
    UnknownDevice,
    TooManyAssistants,
    IdentityTaken(Platform),
    UnknownIdentity,
    LastIdentity,
    HandleTaken,
    NotSaved,
}

fn assistants_table(platform: Platform) -> &'static str {
    match platform {
        Platform::Twitch => "twitch_assistants",
        Platform::Kick => "kick_assistants",
    }
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Assistant {
    #[serde(rename = "id")]
    pub user_id: String,
    pub login: String,
    pub name: String,
    pub avatar: Option<String>,
    pub preview: bool,
    pub go_live: bool,
    pub edit_settings: bool,
    pub remote_control: Access,
    pub secrets: bool,
    pub ai_apps: bool,
    pub last_active: Option<u64>,
    pub last_remote_control: Option<u64>,
}

impl Assistant {
    pub fn new(user_id: String, login: String, name: String) -> Self {
        Self {
            user_id,
            login,
            name,
            avatar: None,
            preview: false,
            go_live: false,
            edit_settings: false,
            remote_control: Access::None,
            secrets: false,
            ai_apps: false,
            last_active: None,
            last_remote_control: None,
        }
    }
}

#[derive(Clone, Copy, Debug)]
pub enum Permission {
    Preview,
    GoLive,
    EditSettings,
    Secrets,
    AiApps,
}

impl Permission {
    fn column(self) -> &'static str {
        match self {
            Self::Preview => "preview",
            Self::GoLive => "go_live",
            Self::EditSettings => "edit_settings",
            Self::Secrets => "secrets",
            Self::AiApps => "ai_apps",
        }
    }
}

#[derive(Clone, Copy, Debug, Default, Deserialize, Eq, Ord, PartialEq, PartialOrd, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Access {
    #[default]
    None,
    View,
    Control,
}

impl Access {
    pub fn of(level: u8) -> Self {
        match level {
            0 => Self::None,
            1 => Self::View,
            _ => Self::Control,
        }
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Rights {
    pub preview: bool,
    pub go_live: bool,
    pub edit_settings: bool,
    pub remote_control: Access,
    pub secrets: bool,
    pub ai_apps: bool,
}

impl Rights {
    pub fn all() -> Self {
        Self {
            preview: true,
            go_live: true,
            edit_settings: true,
            remote_control: Access::Control,
            secrets: true,
            ai_apps: true,
        }
    }

    pub fn permits(&self, permission: Permission) -> bool {
        match permission {
            Permission::Preview => self.preview,
            Permission::GoLive => self.go_live,
            Permission::EditSettings => self.edit_settings,
            Permission::Secrets => self.secrets,
            Permission::AiApps => self.ai_apps,
        }
    }

    pub fn or(self, other: Self) -> Self {
        Self {
            preview: self.preview || other.preview,
            go_live: self.go_live || other.go_live,
            edit_settings: self.edit_settings || other.edit_settings,
            remote_control: self.remote_control.max(other.remote_control),
            secrets: self.secrets || other.secrets,
            ai_apps: self.ai_apps || other.ai_apps,
        }
    }
}

#[derive(Debug, PartialEq)]
pub struct KnownDevice {
    pub id: String,
    pub name: String,
    pub last_seen: u64,
}

const ACCOUNT_OF_PAGE: &str = "(SELECT id FROM accounts WHERE page_id = ?1)";

pub fn device_ids(connection: &Connection, page_id: &str) -> Vec<String> {
    query_all(
        connection,
        &format!(
            "SELECT id FROM devices WHERE account = {ACCOUNT_OF_PAGE} ORDER BY last_seen DESC, rowid DESC"
        ),
        [page_id],
        |row| row.get(0),
        format_args!("read the devices of {page_id}"),
    )
}

const COLUMNS: &str = "id, page_id, moblin_key, sessions, merchant_id, paypal_tracking_id, stripe_account_id, stripe_ready, premium, handle, display_name, banned, verified, auto_clips";

const IDENTITIES: &str = "(SELECT json_group_array(json_object('platform', platform, 'user_id', user_id, 'login', login, 'name', name, 'avatar', avatar) ORDER BY platform = 'twitch' DESC, platform) FROM identities WHERE account = accounts.id)";

fn account(row: &Row) -> rusqlite::Result<Account> {
    let identities: String = row.get(14)?;
    let identities = serde_json::from_str(&identities).map_err(|error| {
        rusqlite::Error::FromSqlConversionFailure(14, rusqlite::types::Type::Text, error.into())
    })?;
    Ok(Account {
        id: row.get(0)?,
        identities,
        page_id: row.get(1)?,
        moblin_cloud_key: row.get(2)?,
        sessions: row.get(3)?,
        merchant_id: row.get(4)?,
        paypal_tracking_id: row.get(5)?,
        stripe_account_id: row.get(6)?,
        stripe_ready: row.get(7)?,
        premium: row.get(8)?,
        handle: row.get(9)?,
        display_name: row.get(10)?,
        banned: row.get(11)?,
        verified: row.get(12)?,
        auto_clips: row.get(13)?,
    })
}

fn read(connection: &Connection, id: &str) -> rusqlite::Result<Option<Account>> {
    connection
        .query_row(
            &format!("SELECT {COLUMNS}, {IDENTITIES} FROM accounts WHERE id = ?1"),
            [id],
            account,
        )
        .optional()
}

fn save_identity(connection: &Connection, id: &str, identity: &Identity) -> rusqlite::Result<()> {
    connection.execute(
        "INSERT OR REPLACE INTO identities (platform, user_id, account, login, name, avatar) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![
            identity.platform.name(),
            identity.user_id,
            id,
            identity.login,
            identity.name,
            identity.avatar,
        ],
    )?;
    connection.execute(
        "UPDATE identities SET login = '' WHERE platform = ?1 AND user_id != ?2 AND login != '' AND login = lower(trim(?3))",
        params![identity.platform.name(), identity.user_id, identity.login],
    )?;
    Ok(())
}

fn account_of_identity(
    connection: &Connection,
    platform: Platform,
    user_id: &str,
) -> rusqlite::Result<Option<String>> {
    connection
        .query_row(
            "SELECT account FROM identities WHERE platform = ?1 AND user_id = ?2",
            [platform.name(), user_id],
            |row| row.get(0),
        )
        .optional()
}

fn not_saved(error: rusqlite::Error) -> AccountError {
    warn!("failed to save accounts: {error:#}");
    AccountError::NotSaved
}

pub struct Accounts {
    database: Arc<Database>,
    active: Mutex<HashMap<(String, String, bool), Instant>>,
}

impl Accounts {
    pub fn new(database: Arc<Database>) -> Self {
        Self {
            database,
            active: Mutex::default(),
        }
    }

    pub fn active(&self, account: &str, page_id: &str, remote_control: bool) -> bool {
        {
            let mut active = self.active.lock().unwrap();
            let key = |remote_control| (account.to_string(), page_id.to_string(), remote_control);
            if active
                .get(&key(remote_control))
                .is_some_and(|at| at.elapsed() < Duration::from_secs(30))
            {
                return false;
            }
            active.retain(|_, at| at.elapsed() < Duration::from_secs(30));
            active.insert(key(remote_control), Instant::now());
            active.insert(key(false), Instant::now());
        }
        let result = self.database.lock().execute(
            if remote_control {
                "INSERT INTO assistant_activity (account, page, at, remote_control_at) VALUES (?1, ?2, ?3, ?3)
                 ON CONFLICT (account, page) DO UPDATE SET at = excluded.at, remote_control_at = excluded.at"
            } else {
                "INSERT INTO assistant_activity (account, page, at) VALUES (?1, ?2, ?3)
                 ON CONFLICT (account, page) DO UPDATE SET at = excluded.at"
            },
            params![account, page_id, now()],
        );
        if let Err(error) = result {
            warn!("failed to save the activity of {account} on {page_id}: {error:#}");
            return false;
        }
        true
    }

    pub fn get(&self, id: &str) -> Option<Account> {
        self.find("id = ?1", id)
    }

    pub fn signed_in(
        &self,
        identity: &Identity,
        new_id: String,
        page_id: String,
        moblin_cloud_key: String,
    ) -> Result<Account, AccountError> {
        let mut database = self.database.lock();
        let transaction = database.transaction().map_err(not_saved)?;
        let existing = account_of_identity(&transaction, identity.platform, &identity.user_id)
            .map_err(not_saved)?;
        let id = match existing {
            Some(id) => id,
            None => {
                let id = new_id;
                if count(&transaction).map_err(not_saved)? >= 10000 {
                    return Err(AccountError::Full);
                }
                let handle = free_handle(&transaction, &identity.login).map_err(not_saved)?;
                transaction
                    .execute(
                        &format!("INSERT INTO accounts ({COLUMNS}) VALUES (?1, ?2, ?3, 0, NULL, NULL, NULL, 0, 0, ?4, NULL, 0, 0, 0)"),
                        params![id, page_id, moblin_cloud_key, handle],
                    )
                    .map_err(not_saved)?;
                transaction
                    .execute(
                        "INSERT OR IGNORE INTO pages (id, settings) VALUES (?1, '{}')",
                        [&page_id],
                    )
                    .map_err(not_saved)?;
                id
            }
        };
        save_identity(&transaction, &id, identity).map_err(not_saved)?;
        let account = read(&transaction, &id)
            .map_err(not_saved)?
            .ok_or(AccountError::Unknown)?;
        transaction.commit().map_err(not_saved)?;
        Ok(account)
    }

    pub fn link(&self, id: &str, identity: &Identity) -> Result<Account, AccountError> {
        let mut database = self.database.lock();
        let transaction = database.transaction().map_err(not_saved)?;
        read(&transaction, id)
            .map_err(not_saved)?
            .ok_or(AccountError::Unknown)?;
        if let Some(other) = account_of_identity(&transaction, identity.platform, &identity.user_id)
            .map_err(not_saved)?
            && other != id
        {
            return Err(AccountError::IdentityTaken(identity.platform));
        }
        save_identity(&transaction, id, identity).map_err(not_saved)?;
        let account = read(&transaction, id)
            .map_err(not_saved)?
            .ok_or(AccountError::Unknown)?;
        transaction.commit().map_err(not_saved)?;
        Ok(account)
    }

    pub fn unlink(&self, id: &str, platform: Platform) -> Result<Account, AccountError> {
        let mut database = self.database.lock();
        let transaction = database.transaction().map_err(not_saved)?;
        let account = read(&transaction, id)
            .map_err(not_saved)?
            .ok_or(AccountError::Unknown)?;
        if account.identity(platform).is_none() {
            return Err(AccountError::UnknownIdentity);
        }
        if account.identities.len() < 2 {
            return Err(AccountError::LastIdentity);
        }
        transaction
            .execute(
                "DELETE FROM identities WHERE account = ?1 AND platform = ?2",
                [id, platform.name()],
            )
            .map_err(not_saved)?;
        let account = read(&transaction, id)
            .map_err(not_saved)?
            .ok_or(AccountError::Unknown)?;
        transaction.commit().map_err(not_saved)?;
        Ok(account)
    }

    pub fn account_of_identity(&self, platform: Platform, user_id: &str) -> Option<String> {
        account_of_identity(&self.database.read(), platform, user_id).unwrap_or_else(|error| {
            warn!("failed to read identities: {error:#}");
            None
        })
    }

    pub fn page_of_login(&self, platform: Platform, login: &str) -> Option<String> {
        self.database
            .read()
            .query_row(
                "SELECT page_id FROM identities JOIN accounts ON accounts.id = identities.account
                 WHERE platform = ?1 AND identities.login != '' AND identities.login = lower(trim(?2))
                 AND NOT banned",
                [platform.name(), login],
                |row| row.get(0),
            )
            .optional()
            .unwrap_or_else(|error| {
                warn!("failed to read identities: {error:#}");
                None
            })
    }

    pub fn page_of_twitch_id(&self, user_id: &str) -> Option<String> {
        self.database
            .read()
            .query_row(
                "SELECT page_id FROM identities JOIN accounts ON accounts.id = identities.account
                 WHERE platform = 'twitch' AND user_id = ?1 AND NOT banned",
                [user_id],
                |row| row.get(0),
            )
            .optional()
            .unwrap_or_else(|error| {
                warn!("failed to read identities: {error:#}");
                None
            })
    }

    pub fn page_of_handle(&self, handle: &str) -> Option<String> {
        self.database
            .read()
            .query_row(
                "SELECT page_id FROM accounts WHERE handle = lower(trim(?1)) AND NOT banned",
                [handle],
                |row| row.get(0),
            )
            .optional()
            .unwrap_or_else(|error| {
                warn!("failed to read accounts: {error:#}");
                None
            })
    }

    pub fn set_names(
        &self,
        id: &str,
        handle: &str,
        display_name: Option<&str>,
    ) -> Result<Account, AccountError> {
        let mut database = self.database.lock();
        let transaction = database.transaction().map_err(not_saved)?;
        let taken = transaction
            .query_row(
                "SELECT 1 FROM accounts WHERE handle = ?1 AND id != ?2",
                params![handle, id],
                |_| Ok(()),
            )
            .optional()
            .map_err(not_saved)?;
        if taken.is_some() {
            return Err(AccountError::HandleTaken);
        }
        transaction
            .execute(
                "UPDATE accounts SET handle = ?2, display_name = ?3, display_name_key = ?4
                 WHERE id = ?1",
                params![
                    id,
                    handle,
                    display_name,
                    display_name.map(str::to_lowercase)
                ],
            )
            .map_err(not_saved)?;
        let account = read(&transaction, id)
            .map_err(not_saved)?
            .ok_or(AccountError::Unknown)?;
        transaction.commit().map_err(not_saved)?;
        Ok(account)
    }

    pub fn of_page(&self, page_id: &str) -> Option<Account> {
        self.find("page_id = ?1 AND NOT banned", page_id)
    }

    pub fn page(&self, page_id: &str) -> Option<(Account, Look)> {
        self.database
            .read()
            .prepare_cached(&format!(
                "SELECT {COLUMNS}, {IDENTITIES},
                        (SELECT settings FROM pages WHERE id = accounts.page_id),
                        (SELECT version FROM page_images WHERE id = accounts.page_id),
                        (SELECT icon FROM page_icons WHERE id = accounts.page_id)
                 FROM accounts WHERE page_id = ?1 AND NOT banned LIMIT 1"
            ))
            .and_then(|mut statement| {
                statement
                    .query_row([page_id], |row| {
                        Ok((
                            account(row)?,
                            Look::new(page_id, row.get(15)?, row.get(16)?, row.get(17)?),
                        ))
                    })
                    .optional()
            })
            .unwrap_or_else(|error| {
                warn!("failed to read accounts: {error:#}");
                None
            })
    }

    pub fn get_many(&self, ids: &[&str]) -> HashMap<String, Account> {
        let ids = serde_json::to_string(ids).unwrap_or_default();
        query_all(
            &self.database.read(),
            &format!(
                "SELECT {COLUMNS}, {IDENTITIES} FROM accounts
                 WHERE id IN (SELECT value FROM json_each(?1))"
            ),
            [ids],
            |row| {
                let account = account(row)?;
                Ok((account.id.clone(), account))
            },
            "read accounts",
        )
    }

    pub fn of_pages(&self, pages: &[&str]) -> HashMap<String, (Account, Option<String>)> {
        let pages = serde_json::to_string(pages).unwrap_or_default();
        query_all(
            &self.database.read(),
            &format!(
                "SELECT {COLUMNS}, {IDENTITIES},
                        (SELECT json_extract(settings, '$.accent') FROM pages
                         WHERE id = accounts.page_id)
                 FROM accounts WHERE page_id IN (SELECT value FROM json_each(?1))"
            ),
            [pages],
            |row| {
                let account = account(row)?;
                Ok((account.page_id.clone(), (account, row.get(15)?)))
            },
            "read accounts",
        )
    }

    pub fn mapped(&self, start: &str) -> Vec<(Account, Option<String>)> {
        let start = start.trim().to_lowercase();
        if start.is_empty() {
            return Vec::new();
        }
        query_all(
            &self.database.read(),
            &format!(
                "SELECT {COLUMNS}, {IDENTITIES},
                        (SELECT json_extract(settings, '$.accent') FROM pages
                         WHERE id = accounts.page_id)
                 FROM accounts WHERE id IN (
                     SELECT id FROM (
                         SELECT id FROM accounts WHERE handle >= ?1 AND handle < ?2 LIMIT 5000
                     )
                     UNION SELECT id FROM (
                         SELECT id FROM accounts
                         WHERE display_name_key >= ?1 AND display_name_key < ?2 LIMIT 5000
                     )
                     UNION SELECT account FROM (
                         SELECT account FROM identities
                         WHERE platform = 'twitch' AND login >= ?1 AND login < ?2 LIMIT 5000
                     )
                     UNION SELECT account FROM (
                         SELECT account FROM identities
                         WHERE platform = 'kick' AND login >= ?1 AND login < ?2 LIMIT 5000
                     )
                 ) AND NOT banned AND EXISTS (SELECT 1 FROM places WHERE page = accounts.page_id AND public)
                 ORDER BY handle LIMIT 10"
            ),
            [&start, &format!("{start}\u{10FFFF}")],
            |row| Ok((account(row)?, row.get(15)?)),
            "read accounts",
        )
    }

    pub fn page_of_moblin_cloud_key(&self, moblin_cloud_key: &str) -> Option<String> {
        self.database
            .read()
            .query_row(
                "SELECT page_id FROM accounts WHERE moblin_key = ?1 AND NOT banned",
                [moblin_cloud_key],
                |row| row.get(0),
            )
            .optional()
            .unwrap_or_else(|error| {
                warn!("failed to read accounts: {error:#}");
                None
            })
    }

    pub fn replace_moblin_cloud_key(
        &self,
        id: &str,
        moblin_cloud_key: String,
    ) -> Result<Account, AccountError> {
        self.change(id, |account| {
            account.moblin_cloud_key = moblin_cloud_key;
            Ok(())
        })
    }

    pub fn seen_device(&self, page_id: &str, device: &str) -> Option<String> {
        let mut database = self.database.lock();
        let result = database.transaction().and_then(|transaction| {
            let now = now();
            transaction.execute(
                &format!("DELETE FROM devices WHERE account = {ACCOUNT_OF_PAGE} AND id != ?2 AND last_seen < ?3"),
                params![page_id, device, now.saturating_sub(30 * 24 * 60 * 60)],
            )?;
            let known = transaction
                .query_row(
                    &format!("UPDATE devices SET last_seen = ?3 WHERE account = {ACCOUNT_OF_PAGE} AND id = ?2 RETURNING name"),
                    params![page_id, device, now],
                    |row| row.get(0),
                )
                .optional()?;
            let name = match known {
                Some(name) => name,
                None => {
                    transaction.execute(
                        &format!(
                            "DELETE FROM devices WHERE account = {ACCOUNT_OF_PAGE} AND rowid NOT IN
                             (SELECT rowid FROM devices WHERE account = {ACCOUNT_OF_PAGE} ORDER BY last_seen DESC, rowid DESC LIMIT 19)"
                        ),
                        [page_id],
                    )?;
                    let names = transaction
                        .prepare(&format!("SELECT name FROM devices WHERE account = {ACCOUNT_OF_PAGE}"))?
                        .query_map([page_id], |row| row.get(0))?
                        .collect::<rusqlite::Result<Vec<String>>>()?;
                    let name = (1..)
                        .map(|number| format!("Moblin {number}"))
                        .find(|name| !names.contains(name))
                        .unwrap();
                    transaction.execute(
                        &format!("INSERT INTO devices (account, id, name, last_seen) VALUES ({ACCOUNT_OF_PAGE}, ?2, ?3, ?4)"),
                        params![page_id, device, name, now],
                    )?;
                    name
                }
            };
            transaction.commit()?;
            Ok(name)
        });
        result
            .inspect_err(|error| warn!("failed to save device {device} of {page_id}: {error:#}"))
            .ok()
    }

    pub fn rename_device(
        &self,
        page_id: &str,
        device: &str,
        name: &str,
    ) -> Result<(), AccountError> {
        let renamed = self
            .database
            .lock()
            .execute(
                &format!(
                    "UPDATE devices SET name = ?3 WHERE account = {ACCOUNT_OF_PAGE} AND id = ?2"
                ),
                params![page_id, device, name],
            )
            .map_err(not_saved)?;
        if renamed == 0 {
            return Err(AccountError::UnknownDevice);
        }
        Ok(())
    }

    pub fn remove_device(&self, page_id: &str, device: &str) -> Result<(), AccountError> {
        let removed = self
            .database
            .lock()
            .execute(
                &format!("DELETE FROM devices WHERE account = {ACCOUNT_OF_PAGE} AND id = ?2"),
                params![page_id, device],
            )
            .map_err(not_saved)?;
        if removed == 0 {
            return Err(AccountError::UnknownDevice);
        }
        Ok(())
    }

    pub fn monitor_layout(&self, id: &str, page_id: &str) -> Option<String> {
        self.database
            .read()
            .query_row(
                "SELECT layout FROM monitor_layouts WHERE account = ?1
                 ORDER BY page = ?2 DESC, updated_at DESC, rowid DESC LIMIT 1",
                [id, page_id],
                |row| row.get(0),
            )
            .optional()
            .unwrap_or_else(|error| {
                warn!("failed to read the monitor layout of {id}: {error:#}");
                None
            })
    }

    pub fn set_monitor_layout(
        &self,
        id: &str,
        page_id: &str,
        layout: &str,
    ) -> Result<(), AccountError> {
        self.database
            .lock()
            .execute(
                "INSERT INTO monitor_layouts (account, page, layout, updated_at)
                 VALUES (?1, ?2, ?3, ?4)
                 ON CONFLICT (account, page) DO UPDATE
                 SET layout = excluded.layout, updated_at = excluded.updated_at",
                params![id, page_id, layout, now()],
            )
            .map_err(not_saved)?;
        Ok(())
    }

    pub fn left_device(&self, page_id: &str, device: &str) {
        let result = self.database.lock().execute(
            &format!(
                "UPDATE devices SET last_seen = ?3 WHERE account = {ACCOUNT_OF_PAGE} AND id = ?2"
            ),
            params![page_id, device, now()],
        );
        if let Err(error) = result {
            warn!("failed to save device {device} of {page_id}: {error:#}");
        }
    }

    pub fn known_devices(&self, page_id: &str) -> Vec<KnownDevice> {
        query_all(
            &self.database.read(),
            &format!(
                "SELECT id, name, last_seen FROM devices WHERE account = {ACCOUNT_OF_PAGE}
                 ORDER BY last_seen DESC, rowid DESC"
            ),
            [page_id],
            |row| {
                Ok(KnownDevice {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    last_seen: row.get(2)?,
                })
            },
            format_args!("read the devices of {page_id}"),
        )
    }

    pub fn start_paypal(&self, id: &str, tracking_id: String) -> Result<Account, AccountError> {
        self.change(id, |account| {
            account.paypal_tracking_id = Some(tracking_id);
            Ok(())
        })
    }

    pub fn connect_paypal(
        &self,
        id: &str,
        tracking_id: &str,
        merchant_id: String,
    ) -> Result<Account, AccountError> {
        self.change(id, |account| {
            if account.paypal_tracking_id.as_deref() == Some(tracking_id) {
                account.merchant_id = Some(merchant_id);
                account.paypal_tracking_id = None;
            }
            Ok(())
        })
    }

    pub fn of_paypal_tracking_id(&self, tracking_id: &str) -> Option<String> {
        self.database
            .read()
            .query_row(
                "SELECT id FROM accounts WHERE paypal_tracking_id = ?1",
                [tracking_id],
                |row| row.get(0),
            )
            .optional()
            .unwrap_or_else(|error| {
                warn!("failed to read accounts: {error:#}");
                None
            })
    }

    pub fn disconnect_paypal(&self, merchant_id: &str) -> Vec<String> {
        query_all(
            &self.database.lock(),
            "UPDATE accounts SET merchant_id = NULL WHERE merchant_id = ?1 RETURNING id",
            [merchant_id],
            |row| row.get(0),
            "save accounts",
        )
    }

    pub fn forget_paypal(&self, id: &str) -> Result<Account, AccountError> {
        self.change(id, |account| {
            account.merchant_id = None;
            account.paypal_tracking_id = None;
            Ok(())
        })
    }

    pub fn start_stripe(&self, id: &str, account_id: String) -> Result<Account, AccountError> {
        self.change(id, |account| {
            if account.stripe_account_id.as_ref() != Some(&account_id) {
                account.stripe_account_id = Some(account_id);
                account.stripe_ready = false;
            }
            Ok(())
        })
    }

    pub fn stripe_ready(
        &self,
        id: &str,
        account_id: &str,
        ready: bool,
    ) -> Result<Account, AccountError> {
        self.change(id, |account| {
            if account.stripe_account_id.as_deref() == Some(account_id) {
                account.stripe_ready = ready;
            }
            Ok(())
        })
    }

    pub fn set_premium(&self, id: &str, premium: bool) -> Result<Account, AccountError> {
        self.change(id, |account| {
            account.premium = premium;
            Ok(())
        })
    }

    pub fn set_auto_clips(&self, id: &str, auto_clips: bool) -> Result<Account, AccountError> {
        self.change(id, |account| {
            account.auto_clips = auto_clips;
            Ok(())
        })
    }

    pub fn premium(&self) -> Vec<Account> {
        self.list(
            "premium ORDER BY (SELECT min(login) FROM identities WHERE account = accounts.id)",
            [],
        )
    }

    pub fn set_banned(&self, id: &str, banned: bool) -> Result<Account, AccountError> {
        let mut database = self.database.lock();
        let transaction = database.transaction().map_err(not_saved)?;
        let old = read(&transaction, id)
            .map_err(not_saved)?
            .ok_or(AccountError::Unknown)?;
        if old.banned == banned {
            return Ok(old);
        }
        transaction
            .execute(
                "UPDATE accounts SET banned = ?2, sessions = sessions + 1 WHERE id = ?1",
                params![id, banned],
            )
            .map_err(not_saved)?;
        if banned {
            transaction
                .execute(
                    "UPDATE places SET cell = -1 WHERE page = ?1",
                    [&old.page_id],
                )
                .map_err(not_saved)?;
        } else {
            let places: Vec<(String, f64, f64)> = transaction
                .prepare("SELECT id, latitude, longitude FROM places WHERE page = ?1 AND public")
                .and_then(|mut statement| {
                    statement
                        .query_map([&old.page_id], |row| {
                            Ok((row.get(0)?, row.get(1)?, row.get(2)?))
                        })?
                        .collect()
                })
                .map_err(not_saved)?;
            for (place, latitude, longitude) in places {
                transaction
                    .execute(
                        "UPDATE places SET cell = ?2 WHERE id = ?1",
                        params![place, cell(latitude, longitude)],
                    )
                    .map_err(not_saved)?;
            }
        }
        transaction
            .execute(
                "UPDATE place_tags SET cell = (SELECT cell FROM places WHERE id = place)
                 WHERE place IN (SELECT id FROM places WHERE page = ?1)",
                [&old.page_id],
            )
            .map_err(not_saved)?;
        let account = read(&transaction, id)
            .map_err(not_saved)?
            .ok_or(AccountError::Unknown)?;
        transaction.commit().map_err(not_saved)?;
        Ok(account)
    }

    pub fn banned(&self) -> Vec<Account> {
        self.list("banned ORDER BY handle", [])
    }

    pub fn set_verified(&self, id: &str, verified: bool) -> Result<Account, AccountError> {
        let mut database = self.database.lock();
        let transaction = database.transaction().map_err(not_saved)?;
        let mut account = read(&transaction, id)
            .map_err(not_saved)?
            .ok_or(AccountError::Unknown)?;
        if account.verified == verified {
            return Ok(account);
        }
        transaction
            .execute(
                "UPDATE accounts SET verified = ?2 WHERE id = ?1",
                params![id, verified],
            )
            .map_err(not_saved)?;
        transaction
            .execute(
                "UPDATE places SET verified = ?2 WHERE page = ?1",
                params![account.page_id, verified],
            )
            .map_err(not_saved)?;
        transaction.commit().map_err(not_saved)?;
        account.verified = verified;
        Ok(account)
    }

    pub fn verified(&self) -> Vec<Account> {
        self.list("verified ORDER BY handle", [])
    }

    pub fn search(&self, text: &str) -> Vec<Account> {
        let text = text.trim();
        if text.is_empty() {
            return Vec::new();
        }
        let escaped = text
            .replace('\\', "\\\\")
            .replace('%', "\\%")
            .replace('_', "\\_");
        self.list(
            "handle LIKE ?1 ESCAPE '\\' ORDER BY handle NOT LIKE ?2 ESCAPE '\\', handle LIMIT 20",
            [format!("%{escaped}%"), format!("{escaped}%")],
        )
    }

    fn list(&self, condition: &str, values: impl rusqlite::Params) -> Vec<Account> {
        query_all(
            &self.database.read(),
            &format!("SELECT {COLUMNS}, {IDENTITIES} FROM accounts WHERE {condition}"),
            values,
            account,
            "read accounts",
        )
    }

    pub fn forget_stripe(&self, id: &str) -> Result<Account, AccountError> {
        self.change(id, |account| {
            account.stripe_account_id = None;
            account.stripe_ready = false;
            Ok(())
        })
    }

    pub fn add_assistant(
        &self,
        platform: Platform,
        broadcaster: &str,
        assistant: &Assistant,
    ) -> Result<(), AccountError> {
        let table = assistants_table(platform);
        let mut database = self.database.lock();
        let transaction = database.transaction().map_err(not_saved)?;
        let listed: u32 = transaction
            .query_row(
                &format!("SELECT count(*) FROM {table} WHERE broadcaster = ?1 AND assistant != ?2"),
                [broadcaster, &assistant.user_id],
                |row| row.get(0),
            )
            .map_err(not_saved)?;
        if listed >= 50 {
            return Err(AccountError::TooManyAssistants);
        }
        transaction
            .execute(
                &format!(
                    "INSERT INTO {table} (broadcaster, assistant, login, name) VALUES (?1, ?2, ?3, ?4)
                     ON CONFLICT (broadcaster, assistant) DO UPDATE SET login = excluded.login, name = excluded.name"
                ),
                [broadcaster, &assistant.user_id, &assistant.login, &assistant.name],
            )
            .map_err(not_saved)?;
        transaction.commit().map_err(not_saved)
    }

    pub fn remove_assistant(
        &self,
        platform: Platform,
        broadcaster: &str,
        assistant: &str,
    ) -> Result<(), AccountError> {
        let table = assistants_table(platform);
        let removed = self
            .database
            .lock()
            .execute(
                &format!("DELETE FROM {table} WHERE broadcaster = ?1 AND assistant = ?2"),
                [broadcaster, assistant],
            )
            .map_err(not_saved)?;
        if removed == 0 {
            return Err(AccountError::UnknownAssistant);
        }
        Ok(())
    }

    pub fn set_assistant_permission(
        &self,
        platform: Platform,
        broadcaster: &str,
        assistant: &str,
        permission: Permission,
        on: bool,
    ) -> Result<(), AccountError> {
        self.set_assistant_column(
            platform,
            broadcaster,
            assistant,
            permission.column(),
            on as u8,
        )
    }

    pub fn set_assistant_access(
        &self,
        platform: Platform,
        broadcaster: &str,
        assistant: &str,
        access: Access,
    ) -> Result<(), AccountError> {
        self.set_assistant_column(
            platform,
            broadcaster,
            assistant,
            "remote_control",
            access as u8,
        )
    }

    fn set_assistant_column(
        &self,
        platform: Platform,
        broadcaster: &str,
        assistant: &str,
        column: &str,
        value: u8,
    ) -> Result<(), AccountError> {
        let table = assistants_table(platform);
        let changed = self
            .database
            .lock()
            .execute(
                &format!(
                    "UPDATE {table} SET {column} = ?3 WHERE broadcaster = ?1 AND assistant = ?2"
                ),
                (broadcaster, assistant, value),
            )
            .map_err(not_saved)?;
        if changed == 0 {
            return Err(AccountError::UnknownAssistant);
        }
        Ok(())
    }

    pub fn assistants_of(
        &self,
        broadcasters: [Option<&str>; 2],
    ) -> (Vec<Assistant>, Vec<Assistant>) {
        let arm = |platform: Platform, broadcaster: &str| {
            let table = assistants_table(platform);
            let name = platform.name();
            format!(
                "SELECT '{name}' AS platform, assistant, coalesce(identities.login, {table}.login), coalesce(identities.name, {table}.name) AS name, identities.avatar, preview, go_live, edit_settings, remote_control, secrets, ai_apps, assistant_activity.at, assistant_activity.remote_control_at
                 FROM {table}
                 LEFT JOIN identities ON identities.platform = '{name}' AND identities.user_id = assistant
                 LEFT JOIN assistant_activity ON assistant_activity.account = identities.account
                     AND assistant_activity.page = (
                         SELECT accounts.page_id FROM identities AS streamer
                         JOIN accounts ON accounts.id = streamer.account
                         WHERE streamer.platform = '{name}' AND streamer.user_id = {broadcaster}
                     )
                 WHERE broadcaster = {broadcaster}"
            )
        };
        let assistants: Vec<(String, Assistant)> = query_all(
            &self.database.read(),
            &format!(
                "{} UNION ALL {} ORDER BY platform DESC, name COLLATE NOCASE",
                arm(Platform::Twitch, "?1"),
                arm(Platform::Kick, "?2")
            ),
            broadcasters,
            |row| {
                Ok((
                    row.get(0)?,
                    Assistant {
                        user_id: row.get(1)?,
                        login: row.get(2)?,
                        name: row.get(3)?,
                        avatar: row.get(4)?,
                        preview: row.get(5)?,
                        go_live: row.get(6)?,
                        edit_settings: row.get(7)?,
                        remote_control: Access::of(row.get(8)?),
                        secrets: row.get(9)?,
                        ai_apps: row.get(10)?,
                        last_active: row.get(11)?,
                        last_remote_control: row.get(12)?,
                    },
                ))
            },
            "read assistants",
        );
        let mut twitch = Vec::new();
        let mut kick = Vec::new();
        for (platform, assistant) in assistants {
            match Platform::parse(&platform) {
                Some(Platform::Twitch) => twitch.push(assistant),
                Some(Platform::Kick) => kick.push(assistant),
                None => {}
            }
        }
        (twitch, kick)
    }

    pub fn rights(&self, platform: Platform, assistant: &str, broadcaster: &str) -> Option<Rights> {
        let table = assistants_table(platform);
        self.database
            .read()
            .query_row(
                &format!(
                    "SELECT preview, go_live, edit_settings, remote_control, secrets, ai_apps FROM {table} WHERE assistant = ?1 AND broadcaster = ?2"
                ),
                [assistant, broadcaster],
                |row| {
                    Ok(Rights {
                        preview: row.get(0)?,
                        go_live: row.get(1)?,
                        edit_settings: row.get(2)?,
                        remote_control: Access::of(row.get(3)?),
                        secrets: row.get(4)?,
                        ai_apps: row.get(5)?,
                    })
                },
            )
            .optional()
            .unwrap_or_else(|error| {
                warn!("failed to read {} assistants: {error:#}", platform.title());
                None
            })
    }

    pub fn assisted_by(&self, assistants: [Option<&str>; 2]) -> Vec<(Platform, Account)> {
        let arm = |platform: Platform, assistant: &str| {
            let table = assistants_table(platform);
            let name = platform.name();
            format!(
                "SELECT {COLUMNS}, {IDENTITIES}, '{name}' AS platform,
                        (SELECT name FROM identities WHERE account = accounts.id AND platform = '{name}') AS channel
                 FROM accounts
                 WHERE NOT banned AND id IN (SELECT identities.account FROM {table}
                              JOIN identities ON identities.platform = '{name}' AND identities.user_id = broadcaster
                              WHERE assistant = {assistant})"
            )
        };
        query_all::<(String, Account), Vec<_>>(
            &self.database.read(),
            &format!(
                "{} UNION ALL {} ORDER BY platform DESC, channel COLLATE NOCASE",
                arm(Platform::Twitch, "?1"),
                arm(Platform::Kick, "?2")
            ),
            assistants,
            |row| Ok((row.get(15)?, account(row)?)),
            "read assistants",
        )
        .into_iter()
        .filter_map(|(platform, account)| Some((Platform::parse(&platform)?, account)))
        .collect()
    }

    pub fn page_of_identity(&self, platform: Platform, user_id: &str) -> Option<String> {
        self.database
            .read()
            .query_row(
                "SELECT page_id FROM identities JOIN accounts ON accounts.id = identities.account
                 WHERE platform = ?1 AND user_id = ?2",
                [platform.name(), user_id],
                |row| row.get(0),
            )
            .optional()
            .unwrap_or_else(|error| {
                warn!("failed to read identities: {error:#}");
                None
            })
    }

    pub fn pages_of_logins(
        &self,
        logins: &[(Platform, String)],
    ) -> Vec<(Platform, String, String, String, String, bool)> {
        let logins = logins
            .iter()
            .map(|(platform, login)| [platform.name(), login.as_str()])
            .collect::<Vec<_>>();
        let logins = serde_json::to_string(&logins).unwrap_or_default();
        query_all::<(String, String, String, String, String, bool), Vec<_>>(
            &self.database.read(),
            "SELECT platform, identities.login, page_id, handle, coalesce(display_name, handle), verified
             FROM identities
             JOIN accounts ON accounts.id = identities.account
             WHERE NOT banned AND identities.login != '' AND (platform, identities.login) IN
                 (SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]') FROM json_each(?1))",
            [logins],
            |row| {
                Ok((
                    row.get(0)?,
                    row.get(1)?,
                    row.get(2)?,
                    row.get(3)?,
                    row.get(4)?,
                    row.get(5)?,
                ))
            },
            "read identities",
        )
        .into_iter()
        .filter_map(|(platform, login, page_id, handle, name, verified)| {
            Some((
                Platform::parse(&platform)?,
                login,
                page_id,
                handle,
                name,
                verified,
            ))
        })
            .collect()
    }

    pub fn sign_out(&self, id: &str) -> Result<Account, AccountError> {
        self.change(id, |account| {
            account.sessions += 1;
            Ok(())
        })
    }

    pub fn delete(&self, id: &str) -> Result<Account, AccountError> {
        let mut database = self.database.lock();
        let transaction = database.transaction().map_err(not_saved)?;
        let account = read(&transaction, id)
            .map_err(not_saved)?
            .ok_or(AccountError::Unknown)?;
        let page_id = account.page_id.as_str();
        let statements = [
            ("DELETE FROM accounts WHERE id = ?1", id),
            ("DELETE FROM identities WHERE account = ?1", id),
            ("DELETE FROM devices WHERE account = ?1", id),
            ("DELETE FROM app_grants WHERE account = ?1", id),
            ("DELETE FROM monitor_layouts WHERE account = ?1", id),
            ("DELETE FROM monitor_layouts WHERE page = ?1", page_id),
            ("DELETE FROM assistant_activity WHERE account = ?1", id),
            ("DELETE FROM assistant_activity WHERE page = ?1", page_id),
            ("DELETE FROM pages WHERE id = ?1", page_id),
            ("DELETE FROM page_images WHERE id = ?1", page_id),
            ("DELETE FROM page_icons WHERE id = ?1", page_id),
            (
                "DELETE FROM place_tags WHERE place IN (SELECT id FROM places WHERE page = ?1)",
                page_id,
            ),
            (
                "DELETE FROM place_auto_clips WHERE place IN (SELECT id FROM places WHERE page = ?1)",
                page_id,
            ),
            ("DELETE FROM places WHERE page = ?1", page_id),
            ("DELETE FROM backups WHERE page = ?1", page_id),
            ("DELETE FROM orders WHERE streamer = ?1", page_id),
            ("DELETE FROM deliveries WHERE streamer = ?1", page_id),
            ("DELETE FROM subscriber_allowances WHERE page = ?1", page_id),
        ];
        for (statement, key) in statements {
            transaction.execute(statement, [key]).map_err(not_saved)?;
        }
        for identity in &account.identities {
            transaction
                .execute(
                    &format!(
                        "DELETE FROM {} WHERE broadcaster = ?1 OR assistant = ?1",
                        assistants_table(identity.platform)
                    ),
                    [&identity.user_id],
                )
                .map_err(not_saved)?;
        }
        transaction.commit().map_err(not_saved)?;
        Ok(account)
    }

    pub fn stats(&self) -> AccountStats {
        self.database
            .read()
            .query_row(
                "SELECT count(*), count(merchant_id), coalesce(sum(stripe_ready), 0), coalesce(sum(premium), 0), coalesce(sum(verified), 0)
                 FROM accounts",
                [],
                |row| {
                    Ok(AccountStats {
                        total: row.get(0)?,
                        paypal: row.get(1)?,
                        stripe: row.get(2)?,
                        premium: row.get(3)?,
                        verified: row.get(4)?,
                    })
                },
            )
            .unwrap_or_else(|error| {
                warn!("failed to count accounts: {error:#}");
                AccountStats::default()
            })
    }

    fn find(&self, condition: &str, value: &str) -> Option<Account> {
        self.database
            .read()
            .prepare_cached(&format!(
                "SELECT {COLUMNS}, {IDENTITIES} FROM accounts WHERE {condition} LIMIT 1"
            ))
            .and_then(|mut statement| statement.query_row([value], account).optional())
            .unwrap_or_else(|error| {
                warn!("failed to read accounts: {error:#}");
                None
            })
    }

    fn change(
        &self,
        id: &str,
        change: impl FnOnce(&mut Account) -> Result<(), AccountError>,
    ) -> Result<Account, AccountError> {
        let mut database = self.database.lock();
        let transaction = database.transaction().map_err(not_saved)?;
        let old = read(&transaction, id)
            .map_err(not_saved)?
            .ok_or(AccountError::Unknown)?;
        let mut account = old.clone();
        change(&mut account)?;
        if old == account {
            return Ok(account);
        }
        transaction
            .execute(
                &format!("INSERT OR REPLACE INTO accounts ({COLUMNS}, display_name_key) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)"),
                params![
                    id,
                    account.page_id,
                    account.moblin_cloud_key,
                    account.sessions,
                    account.merchant_id,
                    account.paypal_tracking_id,
                    account.stripe_account_id,
                    account.stripe_ready,
                    account.premium,
                    account.handle,
                    account.display_name,
                    account.banned,
                    account.verified,
                    account.auto_clips,
                    account.display_name.as_deref().map(str::to_lowercase),
                ],
            )
            .map_err(not_saved)?;
        transaction.commit().map_err(not_saved)?;
        Ok(account)
    }
}

fn count(database: &Connection) -> rusqlite::Result<u64> {
    database.query_row("SELECT count(*) FROM accounts", [], |row| row.get(0))
}

#[cfg(test)]
#[path = "tests/accounts.rs"]
mod tests;
