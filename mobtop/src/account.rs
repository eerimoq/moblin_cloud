use serde::Deserialize;
use serde_json::Value;

use crate::sign_in::Platform;

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Account {
    pub name: String,
    #[serde(default)]
    pub handle: Option<String>,
    pub twitch: Option<Identity>,
    pub kick: Option<Identity>,
    pub devices: Vec<Device>,
    pub settings: Settings,
    #[serde(default)]
    pub assisting: Vec<Assisting>,
    pub remote_control: String,
    pub preview: bool,
    #[serde(default)]
    pub go_live: bool,
}

impl Account {
    pub fn address(&self) -> Option<String> {
        self.handle.clone().or_else(|| {
            [("twitch", &self.twitch), ("kick", &self.kick)]
                .into_iter()
                .find_map(|(platform, identity)| {
                    identity
                        .as_ref()
                        .map(|identity| format!("{platform}/{}", identity.login))
                })
        })
    }
}

#[derive(Clone, Debug, Deserialize)]
pub struct Identity {
    pub login: String,
}

#[derive(Clone, Debug, Deserialize)]
pub struct Device {
    pub id: String,
    pub name: String,
    pub connected: bool,
    pub reconnecting: bool,
    #[serde(default)]
    pub tally: Option<Value>,
}

#[derive(Clone, Debug, Deserialize)]
pub struct Settings {
    pub id: String,
}

#[derive(Clone, Debug, Deserialize)]
pub struct Assisting {
    pub id: String,
    pub platform: String,
    pub name: String,
    pub login: String,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Kind {
    Tip,
    Spin,
    Effect,
    Media,
}

impl Kind {
    pub const ALL: [Kind; 4] = [Kind::Tip, Kind::Spin, Kind::Effect, Kind::Media];

    pub fn name(self) -> &'static str {
        match self {
            Kind::Tip => "tip",
            Kind::Spin => "spin",
            Kind::Effect => "effect",
            Kind::Media => "media",
        }
    }
}

#[derive(Clone, Debug, Default, Deserialize)]
pub struct Recent {
    pub items: Vec<Item>,
    pub more: bool,
}

#[derive(Clone, Debug, Deserialize)]
pub struct AllRecent {
    pub tip: Recent,
    pub spin: Recent,
    pub effect: Recent,
    #[serde(default)]
    pub media: Recent,
}

impl AllRecent {
    pub fn into_kinds(self) -> [(Kind, Recent); 4] {
        [
            (Kind::Tip, self.tip),
            (Kind::Spin, self.spin),
            (Kind::Effect, self.effect),
            (Kind::Media, self.media),
        ]
    }
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    pub id: String,
    pub at: u64,
    pub user: String,
    pub amount: u32,
    pub currency: String,
    pub message: Option<String>,
    pub spins: Option<u32>,
    pub effect: Option<String>,
    pub title: Option<String>,
    pub tier: Option<u8>,
    #[serde(default)]
    pub kick_subscriber: bool,
    pub status: String,
    pub outcome: Option<String>,
    #[serde(default)]
    pub devices: Vec<Received>,
}

#[derive(Clone, Debug, Deserialize)]
pub struct Received {
    pub name: String,
    pub received: bool,
}

#[derive(Clone, Copy, Debug, Deserialize)]
pub struct Platforms {
    twitch: bool,
    kick: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerConfig {
    pub sign_in: Platforms,
}

impl Platforms {
    pub fn configured(self) -> Vec<Platform> {
        [(Platform::Twitch, self.twitch), (Platform::Kick, self.kick)]
            .into_iter()
            .filter_map(|(platform, configured)| configured.then_some(platform))
            .collect()
    }
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Connect {
    pub device_code: String,
    pub user_code: String,
    pub url: String,
    pub interval: u64,
}

pub fn price(amount: u32, currency: &str) -> String {
    format!("{}.{:02} {currency}", amount / 100, amount % 100)
}

pub const EFFECTS: [&str; 13] = [
    "fart",
    "fart-2",
    "bad-chili-fart",
    "perfect-fart",
    "notification-2",
    "boing",
    "cash-register",
    "dingaling",
    "level-up",
    "notification",
    "sfx-magic",
    "whoosh",
    "coin-dropping",
];

pub fn effect_name(id: &str) -> &str {
    match id {
        "fart" => "Fart",
        "fart-2" => "Fart 2",
        "bad-chili-fart" => "Bad chili fart",
        "perfect-fart" => "Perfect fart",
        "notification-2" => "Notification 2",
        "boing" => "Boing",
        "cash-register" => "Cash register",
        "dingaling" => "Dingaling",
        "level-up" => "Level up",
        "notification" => "Notification",
        "sfx-magic" => "SFX magic",
        "whoosh" => "Whoosh",
        "coin-dropping" => "Coin dropping",
        _ => id,
    }
}

impl Item {
    pub fn amount_label(&self) -> String {
        if self.kick_subscriber {
            "Kick subscriber".to_string()
        } else if let Some(tier) = self.tier {
            format!("Tier {tier} subscriber")
        } else {
            price(self.amount, &self.currency)
        }
    }
}

pub fn merge(page: Recent, old: &Recent) -> Recent {
    let last = page.items.last().map(|item| item.id.clone());
    let index = if page.more {
        old.items
            .iter()
            .position(|item| Some(&item.id) == last.as_ref())
    } else {
        None
    };
    match index {
        Some(index) if index + 1 < old.items.len() => Recent {
            items: page
                .items
                .into_iter()
                .chain(old.items[index + 1..].iter().cloned())
                .collect(),
            more: old.more,
        },
        _ => page,
    }
}

pub fn append(old: &mut Recent, page: Recent) {
    for item in page.items {
        if !old.items.iter().any(|old| old.id == item.id) {
            old.items.push(item);
        }
    }
    old.more = page.more;
}

#[cfg(test)]
#[path = "tests/account.rs"]
mod tests;
