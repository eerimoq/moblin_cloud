use std::sync::Arc;

use anyhow::Result;
use axum::Json;
use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::http::header::{CACHE_CONTROL, CONTENT_TYPE, X_CONTENT_TYPE_OPTIONS};
use axum::response::{IntoResponse, Response};
use serde::{Deserialize, Serialize};

use crate::accounts::Platform;
use crate::effects::EFFECTS;
use crate::icons;
use crate::pages::{Settings, SpinOption, Tiers};
use crate::paypal::PayPal;
use crate::remote_control::Wheel;

use super::*;

#[derive(Serialize)]
pub(super) struct NameResponse {
    id: String,
}

#[derive(Serialize)]
pub(super) struct ProfileResponse {
    twitch: Option<PublicIdentity>,
    kick: Option<PublicIdentity>,
    handle: String,
    name: String,
    message: Option<String>,
    accent: String,
    font: Option<String>,
    image: Option<String>,
    icon: Option<String>,
    map: bool,
    verified: bool,
}

#[derive(Serialize)]
struct SignInConfig {
    twitch: bool,
    kick: bool,
}

#[derive(Serialize)]
struct PaymentConfig {
    paypal: bool,
    stripe: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct ConfigResponse {
    sign_in: SignInConfig,
    payments: PaymentConfig,
}

pub(super) async fn handle_config(State(api): State<Arc<Api>>) -> Json<ConfigResponse> {
    Json(ConfigResponse {
        sign_in: SignInConfig {
            twitch: api.auth.has(Platform::Twitch),
            kick: api.auth.has(Platform::Kick),
        },
        payments: PaymentConfig {
            paypal: api.paypal.is_some(),
            stripe: api.stripe.is_some(),
        },
    })
}

pub(super) async fn handle_page(
    State(api): State<Arc<Api>>,
    Path(page_id): Path<String>,
) -> Result<Json<ProfileResponse>, StatusCode> {
    let (account, look) = api.accounts.page(&page_id).ok_or(StatusCode::NOT_FOUND)?;
    Ok(Json(ProfileResponse {
        twitch: public_identity(&account, Platform::Twitch),
        kick: public_identity(&account, Platform::Kick),
        name: account.shown_name().to_string(),
        verified: account.verified,
        handle: account.handle,
        accent: look.settings.accent().to_string(),
        message: look.settings.message,
        font: look.settings.font,
        image: look.image,
        icon: look.icon,
        map: api.places.any(&page_id),
    }))
}

pub(super) async fn handle_icon(Path(id): Path<String>) -> Result<Response, StatusCode> {
    let icon = icons::icon(&id).ok_or(StatusCode::NOT_FOUND)?;
    Ok((
        [
            (CONTENT_TYPE, "image/png"),
            (CACHE_CONTROL, "public, max-age=86400"),
            (X_CONTENT_TYPE_OPTIONS, "nosniff"),
        ],
        icon.data,
    )
        .into_response())
}

pub(super) async fn handle_page_image(
    State(api): State<Arc<Api>>,
    Path(page_id): Path<String>,
) -> Result<Response, StatusCode> {
    api.accounts
        .of_page(&page_id)
        .ok_or(StatusCode::NOT_FOUND)?;
    let (_, image) = api.pages.image(&page_id).ok_or(StatusCode::NOT_FOUND)?;
    Ok((
        [
            (CONTENT_TYPE, "image/jpeg"),
            (CACHE_CONTROL, "public, max-age=31536000, immutable"),
            (X_CONTENT_TYPE_OPTIONS, "nosniff"),
        ],
        image,
    )
        .into_response())
}

pub(super) async fn handle_stored(
    State(api): State<Arc<Api>>,
    Path(key): Path<String>,
) -> Result<Response, StatusCode> {
    let storage = api.storage.as_ref().ok_or(StatusCode::NOT_FOUND)?;
    let content = storage.read(&key).await.ok_or(StatusCode::NOT_FOUND)?;
    Ok((
        [
            (CONTENT_TYPE, crate::storage::content_type(&key)),
            (CACHE_CONTROL, "public, max-age=31536000, immutable"),
            (X_CONTENT_TYPE_OPTIONS, "nosniff"),
        ],
        content,
    )
        .into_response())
}

pub(super) async fn handle_twitch_page(
    State(api): State<Arc<Api>>,
    Path(login): Path<String>,
) -> Result<Json<NameResponse>, StatusCode> {
    page_of_login(&api, Platform::Twitch, &login)
}

pub(super) async fn handle_twitch_id_page(
    State(api): State<Arc<Api>>,
    Path(user_id): Path<String>,
) -> Result<Json<NameResponse>, StatusCode> {
    let id = api
        .accounts
        .page_of_twitch_id(&user_id)
        .ok_or(StatusCode::NOT_FOUND)?;
    Ok(Json(NameResponse { id }))
}

pub(super) async fn handle_kick_page(
    State(api): State<Arc<Api>>,
    Path(login): Path<String>,
) -> Result<Json<NameResponse>, StatusCode> {
    page_of_login(&api, Platform::Kick, &login)
}

pub(super) async fn handle_named_page(
    State(api): State<Arc<Api>>,
    Path(handle): Path<String>,
) -> Result<Json<NameResponse>, StatusCode> {
    let id = api
        .accounts
        .page_of_handle(&handle)
        .ok_or(StatusCode::NOT_FOUND)?;
    Ok(Json(NameResponse { id }))
}

fn page_of_login(
    api: &Api,
    platform: Platform,
    login: &str,
) -> Result<Json<NameResponse>, StatusCode> {
    let id = api
        .accounts
        .page_of_login(platform, login)
        .ok_or(StatusCode::NOT_FOUND)?;
    Ok(Json(NameResponse { id }))
}

#[derive(Deserialize)]
pub(super) struct AddressesQuery {
    logins: String,
}

#[derive(Serialize)]
pub(super) struct PageAddress {
    url: String,
    name: String,
    verified: bool,
    icon: Option<String>,
}

pub(super) async fn handle_page_addresses(
    State(api): State<Arc<Api>>,
    Query(query): Query<AddressesQuery>,
) -> Json<HashMap<String, PageAddress>> {
    let wanted: Vec<(&str, Platform, &str)> = query
        .logins
        .split(',')
        .take(100)
        .filter_map(|address| {
            let (platform, login) = address.split_once(':')?;
            Some((address, Platform::parse(platform)?, login))
        })
        .collect();
    let logins: Vec<(Platform, String)> = wanted
        .iter()
        .map(|(_, platform, login)| (*platform, login.trim().to_lowercase()))
        .collect();
    let pages: HashMap<(Platform, String), (String, String, String, bool)> = api
        .accounts
        .pages_of_logins(&logins)
        .into_iter()
        .map(|(platform, login, id, handle, name, verified)| {
            ((platform, login), (id, handle, name, verified))
        })
        .collect();
    let icons = api.pages.icons(
        &pages
            .values()
            .map(|(id, _, _, _)| id.clone())
            .collect::<Vec<_>>(),
    );
    Json(
        wanted
            .into_iter()
            .zip(logins)
            .filter_map(|((address, _, _), key)| {
                let (page_id, handle, name, verified) = pages.get(&key)?;
                Some((
                    address.to_string(),
                    PageAddress {
                        url: format!("{}/{handle}", api.auth.frontend_url),
                        name: name.clone(),
                        verified: *verified,
                        icon: icons
                            .get(page_id)
                            .map(|icon| format!("{}/icons/{icon}", api.auth.backend_url)),
                    },
                ))
            })
            .collect(),
    )
}

pub(super) fn page_settings(api: &Api, id: &str) -> (Option<Account>, Settings) {
    match api.accounts.page(id) {
        Some((account, look)) => (Some(account), look.settings),
        None => (None, Settings::default()),
    }
}

pub(super) fn linked_tiers(
    api: &Api,
    account: Option<&Account>,
    tiers: Option<&Tiers>,
) -> Option<Tiers> {
    tiers
        .filter(|_| {
            account.is_some_and(|account| {
                account
                    .identities
                    .iter()
                    .any(|identity| api.auth.has(identity.platform))
            })
        })
        .cloned()
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct PublicStripe {
    publishable_key: String,
    account_id: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct PublicPayment {
    currency: String,
    client_id: Option<String>,
    merchant_id: Option<String>,
    environment: Option<&'static str>,
    stripe: Option<PublicStripe>,
}

fn public_payment(
    api: &Api,
    account: Option<&Account>,
    settings: &Settings,
) -> Option<PublicPayment> {
    let (merchant_id, stripe_account_id) = payment_targets(api, account?);
    let stripe = stripe_account_id.and_then(|account_id| {
        Some(PublicStripe {
            publishable_key: api.stripe.as_ref()?.publishable_key().to_string(),
            account_id,
        })
    });
    if merchant_id.is_none() && stripe.is_none() {
        return None;
    }
    Some(PublicPayment {
        currency: settings.currency().to_string(),
        client_id: api
            .paypal
            .as_ref()
            .filter(|_| merchant_id.is_some())
            .map(|paypal| paypal.client_id().to_string()),
        merchant_id,
        environment: api.paypal.as_ref().map(PayPal::environment),
        stripe,
    })
}

#[derive(Serialize)]
pub(super) struct PublicTips {
    amounts: Vec<u32>,
    #[serde(flatten)]
    payment: PublicPayment,
}

#[derive(Serialize)]
pub(super) struct TipsResponse {
    tips: Option<PublicTips>,
}

pub(super) async fn handle_tips(
    State(api): State<Arc<Api>>,
    Path(page_id): Path<String>,
) -> Json<TipsResponse> {
    let (account, settings) = page_settings(&api, &page_id);
    let payment = public_payment(&api, account.as_ref(), &settings);
    Json(TipsResponse {
        tips: settings
            .tips()
            .zip(payment)
            .map(|(tips, payment)| PublicTips {
                amounts: tips.amounts.clone(),
                payment,
            }),
    })
}

#[derive(Serialize)]
pub(super) struct PublicEffect {
    id: &'static str,
    kind: &'static str,
}

#[derive(Serialize)]
pub(super) struct PublicEffects {
    price: u32,
    #[serde(flatten)]
    payment: PublicPayment,
}

#[derive(Serialize)]
pub(super) struct EffectsResponse {
    effects: Option<PublicEffects>,
    #[serde(rename = "subEffects")]
    sub_effects: Option<Tiers>,
    options: Vec<PublicEffect>,
}

pub(super) async fn handle_effects(
    State(api): State<Arc<Api>>,
    Path(page_id): Path<String>,
) -> Json<EffectsResponse> {
    let (account, settings) = page_settings(&api, &page_id);
    let payment = public_payment(&api, account.as_ref(), &settings);
    Json(EffectsResponse {
        effects: settings
            .effects()
            .zip(payment)
            .map(|(effects, payment)| PublicEffects {
                price: effects.price,
                payment,
            }),
        sub_effects: linked_tiers(&api, account.as_ref(), settings.sub_effects()),
        options: EFFECTS
            .iter()
            .map(|effect| PublicEffect {
                id: effect.id,
                kind: effect.kind,
            })
            .collect(),
    })
}

#[derive(Serialize)]
pub(super) struct PublicMedia {
    price: u32,
    #[serde(flatten)]
    payment: PublicPayment,
}

#[derive(Serialize)]
pub(super) struct MediaResponse {
    media: Option<PublicMedia>,
    #[serde(rename = "subMedia")]
    sub_media: Option<Tiers>,
    seconds: Option<u32>,
    moderated: bool,
    available: bool,
    connected: bool,
}

pub(super) async fn handle_media(
    State(api): State<Arc<Api>>,
    Path(page_id): Path<String>,
) -> Json<MediaResponse> {
    let (account, settings) = page_settings(&api, &page_id);
    let payment = public_payment(&api, account.as_ref(), &settings);
    let media = settings
        .media()
        .zip(payment)
        .map(|(media, payment)| PublicMedia {
            price: media.price,
            payment,
        });
    let sub_media = linked_tiers(&api, account.as_ref(), settings.sub_media());
    let rules = (media.is_some() || sub_media.is_some()).then_some(settings.media_rules());
    Json(MediaResponse {
        media,
        sub_media,
        seconds: rules.map(|rules| rules.seconds),
        moderated: rules.is_some_and(|rules| rules.moderated),
        available: api.remote_control.media_device(&page_id).is_some(),
        connected: api.remote_control.is_connected(&page_id),
    })
}

#[derive(Serialize)]
pub(super) struct PublicSpin {
    options: Vec<SpinOption>,
    #[serde(flatten)]
    payment: PublicPayment,
}

#[derive(Serialize)]
pub(super) struct SpinResponse {
    spin: Option<PublicSpin>,
    #[serde(rename = "subSpins")]
    sub_spins: Option<Tiers>,
    wheel: Option<Wheel>,
    connected: bool,
}

pub(super) async fn handle_spin(
    State(api): State<Arc<Api>>,
    Path(page_id): Path<String>,
) -> Json<SpinResponse> {
    let (account, settings) = page_settings(&api, &page_id);
    let payment = public_payment(&api, account.as_ref(), &settings);
    Json(SpinResponse {
        spin: settings
            .spin()
            .zip(payment)
            .map(|(spin, payment)| PublicSpin {
                options: spin.options.clone(),
                payment,
            }),
        sub_spins: linked_tiers(&api, account.as_ref(), settings.sub_spins()),
        wheel: api.remote_control.wheel(&page_id),
        connected: api.remote_control.is_connected(&page_id),
    })
}
