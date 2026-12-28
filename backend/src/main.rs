mod access;
mod accounts;
mod api;
mod apps;
mod auth;
mod auto_clips;
mod backups;
mod changes;
mod clips;
mod counters;
mod cpu;
mod database;
mod deliveries;
mod effects;
mod icons;
mod images;
mod limits;
mod live;
mod pages;
mod payments;
mod paypal;
mod pictures;
mod places;
mod rate_limit;
mod remote_control;
mod requests;
mod storage;
mod stripe;
mod subscribers;
mod traffic;
mod youtube;
mod zones;

use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use anyhow::{Context, Result};
use axum::Router;
use clap::Parser;
use log::{info, warn};
use reqwest::Client;
use tokio::net::TcpListener;
use tokio::signal::unix::{SignalKind, signal};

use crate::access::SignInAccess;
use crate::accounts::Accounts;
use crate::api::{Api, Timing};
use crate::apps::Apps;
use crate::auth::{Auth, KickApp, OAuthApp};
use crate::auto_clips::AutoClips;
use crate::counters::Counters;
use crate::cpu::Cpu;
use crate::database::Database;
use crate::deliveries::Deliveries;
use crate::live::Live;
use crate::pages::Pages;
use crate::payments::Orders;
use crate::paypal::PayPal;
use crate::places::Places;
use crate::remote_control::Streamers;
use crate::requests::Requests;
use crate::storage::{Config, Storage};
use crate::stripe::Stripe;
use crate::subscribers::Allowances;
use crate::youtube::YouTube;

const TIMEOUT: Duration = Duration::from_secs(15);

#[derive(Parser)]
#[command(
    name = "moblin-cloud-backend",
    version,
    about = "Serves Moblin Cloud: the streamers' tip pages, their dashboard and Moblin's connections"
)]
struct Cli {
    /// Address to listen on.
    #[arg(long, env = "LISTEN", default_value = "127.0.0.1:8080")]
    listen: SocketAddr,
    /// Twitch application client ID.
    #[arg(long, env = "TWITCH_CLIENT_ID", requires = "twitch_client_secret")]
    twitch_client_id: Option<String>,
    /// Twitch application client secret.
    #[arg(
        long,
        env = "TWITCH_CLIENT_SECRET",
        hide_env_values = true,
        requires = "twitch_client_id"
    )]
    twitch_client_secret: Option<String>,
    /// Client ID of the Twitch extension showing travels, whose pages may call this backend.
    #[arg(long, env = "TWITCH_EXTENSION_CLIENT_ID", value_parser = extension_client_id)]
    twitch_extension_client_id: Option<String>,
    /// Kick application client ID.
    #[arg(long, env = "KICK_CLIENT_ID", requires = "kick_client_secret")]
    kick_client_id: Option<String>,
    /// Kick application client secret.
    #[arg(
        long,
        env = "KICK_CLIENT_SECRET",
        hide_env_values = true,
        requires = "kick_client_id"
    )]
    kick_client_secret: Option<String>,
    /// SQLite database.
    #[arg(long, env = "DATABASE")]
    database: PathBuf,
    /// PayPal partner REST app client ID.
    #[arg(
        long,
        env = "PAYPAL_CLIENT_ID",
        requires_all = ["paypal_client_secret", "paypal_partner_id"]
    )]
    paypal_client_id: Option<String>,
    /// PayPal partner REST app client secret.
    #[arg(
        long,
        env = "PAYPAL_CLIENT_SECRET",
        hide_env_values = true,
        requires = "paypal_client_id"
    )]
    paypal_client_secret: Option<String>,
    /// PayPal partner merchant ID.
    #[arg(long, env = "PAYPAL_PARTNER_ID", requires = "paypal_client_id")]
    paypal_partner_id: Option<String>,
    /// PayPal partner BN code.
    #[arg(long, env = "PAYPAL_ATTRIBUTION_ID", requires = "paypal_client_id")]
    paypal_attribution_id: Option<String>,
    /// PayPal webhook ID.
    #[arg(long, env = "PAYPAL_WEBHOOK_ID", requires = "paypal_client_id")]
    paypal_webhook_id: Option<String>,
    /// Use the PayPal sandbox.
    #[arg(long, env = "PAYPAL_SANDBOX")]
    paypal_sandbox: bool,
    /// Base URL of the PayPal API to use instead of PayPal's, for a fake PayPal in tests.
    #[arg(long, value_name = "URL", requires = "paypal_client_id")]
    paypal_url: Option<String>,
    /// Stripe platform secret key. A test mode key takes test payments.
    #[arg(
        long,
        env = "STRIPE_SECRET_KEY",
        hide_env_values = true,
        requires = "stripe_publishable_key"
    )]
    stripe_secret_key: Option<String>,
    /// Stripe platform publishable key.
    #[arg(long, env = "STRIPE_PUBLISHABLE_KEY", requires = "stripe_secret_key")]
    stripe_publishable_key: Option<String>,
    /// Base URL of the Stripe API to use instead of Stripe's, for a fake Stripe in tests.
    #[arg(long, value_name = "URL", requires = "stripe_secret_key")]
    stripe_url: Option<String>,
    /// Base URL of YouTube to look videos up at instead of YouTube's, for a fake YouTube in tests.
    #[arg(long, value_name = "URL")]
    youtube_url: Option<String>,
    /// URL of an S3 compatible storage to keep files in, like the place pictures Moblin sends.
    /// Without it nothing that needs a stored file works.
    #[arg(
        long,
        env = "STORAGE_S3_URL",
        value_name = "URL",
        requires_all = ["storage_s3_bucket", "storage_s3_access_key_id", "storage_s3_secret_access_key", "storage_url"]
    )]
    storage_s3_url: Option<String>,
    /// Bucket of the storage.
    #[arg(long, env = "STORAGE_S3_BUCKET", requires = "storage_s3_url")]
    storage_s3_bucket: Option<String>,
    /// Region of the storage's bucket.
    #[arg(long, env = "STORAGE_S3_REGION", default_value = "auto")]
    storage_s3_region: String,
    /// Access key ID that may put and delete objects in the storage's bucket.
    #[arg(long, env = "STORAGE_S3_ACCESS_KEY_ID", requires = "storage_s3_url")]
    storage_s3_access_key_id: Option<String>,
    /// Secret access key of the access key ID.
    #[arg(
        long,
        env = "STORAGE_S3_SECRET_ACCESS_KEY",
        hide_env_values = true,
        requires = "storage_s3_url"
    )]
    storage_s3_secret_access_key: Option<String>,
    /// Public URL the objects of the storage's bucket are read at by anyone.
    #[arg(
        long,
        env = "STORAGE_URL",
        value_name = "URL",
        requires = "storage_s3_url"
    )]
    storage_url: Option<String>,
    /// Directory to keep files in instead of an S3 compatible storage. This backend serves them.
    #[arg(
        long,
        env = "STORAGE_DIR",
        value_name = "DIR",
        conflicts_with = "storage_s3_url"
    )]
    storage_dir: Option<PathBuf>,
    /// Session signing secret. Random without it.
    #[arg(long, env = "SESSION_SECRET", hide_env_values = true)]
    session_secret: Option<String>,
    /// URL of this backend.
    #[arg(long, env = "BACKEND_URL")]
    backend_url: String,
    /// URL of the frontend.
    #[arg(long, env = "FRONTEND_URL")]
    frontend_url: String,
    /// Base URL of the OAuth and Helix endpoints to sign in with instead of Twitch's, for a
    /// fake Twitch in development and tests. No client ID and secret are needed to sign in then.
    #[arg(long, value_name = "URL")]
    twitch_sign_in_url: Option<String>,
    /// Base URL of the OAuth and API endpoints to sign in with instead of Kick's, for a fake
    /// Kick in development and tests. No client ID and secret are needed to sign in then.
    #[arg(long, value_name = "URL")]
    kick_sign_in_url: Option<String>,
    /// twitch:<Twitch user ID> or kick:<Kick user ID> (a bare ID is a Twitch one) of the
    /// accounts allowed to see the admin page.
    #[arg(long, env = "ADMINS", value_delimiter = ',', value_parser = accounts::admin_key_of)]
    admins: Vec<String>,
    /// Deprecated and ignored: premium accounts are made premium on the admin page.
    #[arg(long, env = "PREMIUM_ACCOUNTS", value_name = "IGNORED")]
    premium_accounts: Option<String>,
    #[arg(long, hide = true, value_name = "SECONDS", default_value_t = payments::DEADLINE.as_secs(), value_parser = clap::value_parser!(u64).range(1..))]
    payment_deadline: u64,
    #[arg(long, hide = true, value_name = "SECONDS", default_value_t = Timing::default().settle.as_secs(), value_parser = clap::value_parser!(u64).range(1..))]
    settle_interval: u64,
    #[arg(long, hide = true, value_name = "SECONDS", default_value_t = Timing::default().delivery_retry.as_secs(), value_parser = clap::value_parser!(u64).range(1..))]
    delivery_retry_interval: u64,
    #[arg(long, hide = true, value_name = "SECONDS", default_value_t = Timing::default().access_recheck.as_secs(), value_parser = clap::value_parser!(u64).range(1..))]
    access_recheck_interval: u64,
    #[arg(long, hide = true, value_name = "SECONDS", default_value_t = Timing::default().moblin_answer.as_secs(), value_parser = clap::value_parser!(u64).range(1..))]
    moblin_answer_timeout: u64,
    #[arg(long, hide = true, value_name = "SECONDS", default_value_t = Timing::default().live.as_secs(), value_parser = clap::value_parser!(u64).range(1..))]
    live_interval: u64,
    #[arg(long, hide = true, value_name = "SECONDS", default_value_t = Timing::default().clips.as_secs(), value_parser = clap::value_parser!(u64).range(1..))]
    clips_interval: u64,
    #[arg(long, hide = true, value_name = "SECONDS", default_value_t = Timing::default().snapshots.as_secs(), value_parser = clap::value_parser!(u64).range(1..))]
    snapshots_interval: u64,
}

fn extension_client_id(value: &str) -> Result<String, String> {
    if !value.is_empty() && value.bytes().all(|byte| byte.is_ascii_alphanumeric()) {
        Ok(value.to_ascii_lowercase())
    } else {
        Err("a Twitch extension client ID is letters and digits".to_string())
    }
}

fn http_client() -> Client {
    Client::builder()
        .user_agent(concat!(
            env!("CARGO_PKG_NAME"),
            "/",
            env!("CARGO_PKG_VERSION"),
            " (+https://cloud.moblin.app)"
        ))
        .timeout(TIMEOUT)
        .build()
        .expect("a client without a proxy or TLS config always builds")
}

#[tokio::main]
async fn main() -> Result<()> {
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("info")).init();
    match limits::raise_open_files() {
        Ok(limit) => info!("at most {limit} open files"),
        Err(error) => warn!("raising the open files limit failed: {error:#}"),
    }
    let mut cli = Cli::parse();
    cli.admins.retain(|key| !key.is_empty());
    if cli
        .premium_accounts
        .as_deref()
        .is_some_and(|value| !value.trim().is_empty())
    {
        warn!(
            "--premium-accounts and PREMIUM_ACCOUNTS are ignored, make accounts premium on the admin page"
        );
    }
    let twitch_app = match (
        &cli.twitch_client_id,
        &cli.twitch_client_secret,
        &cli.twitch_sign_in_url,
    ) {
        (client_id, client_secret, Some(url)) => {
            warn!("signing in with {url} instead of Twitch");
            Some(OAuthApp::at(
                url,
                url,
                client_id.clone().unwrap_or_default(),
                client_secret.clone().unwrap_or_default(),
            ))
        }
        (Some(client_id), Some(client_secret), None) => {
            Some(OAuthApp::twitch(client_id.clone(), client_secret.clone()))
        }
        _ => {
            warn!("no Twitch client ID and secret, not signing in with Twitch");
            None
        }
    };
    let kick_app = match (
        cli.kick_client_id,
        cli.kick_client_secret,
        &cli.kick_sign_in_url,
    ) {
        (client_id, client_secret, Some(url)) => {
            warn!("signing in with {url} instead of Kick");
            Some(KickApp::at(
                url,
                url,
                client_id.unwrap_or_default(),
                client_secret.unwrap_or_default(),
            ))
        }
        (Some(client_id), Some(client_secret), None) => {
            Some(KickApp::kick(client_id, client_secret))
        }
        _ => {
            warn!("no Kick client ID and secret, not signing in with Kick");
            None
        }
    };
    if cli.session_secret.is_none() {
        warn!("no session secret, signing everyone out on restart");
    }
    let storage_dir = cli
        .storage_dir
        .map(|path| {
            info!("storing files in {}", path.display());
            Storage::directory(path, cli.backend_url.trim_end_matches('/'))
        })
        .transpose()?;
    let auth = Auth::new(
        http_client(),
        cli.backend_url,
        cli.frontend_url,
        twitch_app,
        kick_app,
        cli.session_secret.as_deref(),
    )?;
    let database = Database::open(&cli.database)?;
    let accounts = Accounts::new(database.clone());
    let access = SignInAccess::new(database.clone());
    if access.restricted() {
        info!("only letting allowed accounts sign in");
    }
    let remote_control = Streamers::new(Duration::from_secs(60));
    let pages = Pages::new(database.clone());
    let places = Places::new(database.clone());
    let counters = Counters::new(database.clone());
    let deliveries = Deliveries::new(database.clone());
    if cli.admins.is_empty() {
        warn!("no admins, the admin page is unavailable");
    } else {
        info!("{} admins", cli.admins.len());
    }
    let paypal = match (
        cli.paypal_client_id,
        cli.paypal_client_secret,
        cli.paypal_partner_id,
    ) {
        (Some(client_id), Some(client_secret), Some(partner_id)) => {
            let url = match cli.paypal_url {
                Some(url) => {
                    warn!("taking PayPal payments with {url} instead of PayPal");
                    url
                }
                None => {
                    info!(
                        "taking PayPal payments in {} mode",
                        if cli.paypal_sandbox {
                            "sandbox"
                        } else {
                            "live"
                        }
                    );
                    if cli.paypal_sandbox {
                        paypal::SANDBOX_URL
                    } else {
                        paypal::LIVE_URL
                    }
                    .to_string()
                }
            };
            if cli.paypal_webhook_id.is_none() {
                warn!("no PayPal webhook ID, refusing PayPal webhooks");
            }
            Some(PayPal::new(
                http_client(),
                url,
                client_id,
                client_secret,
                partner_id,
                cli.paypal_attribution_id,
                cli.paypal_webhook_id,
            ))
        }
        _ => {
            warn!("no PayPal client ID and secret, PayPal payments are unavailable");
            None
        }
    };
    let stripe = match (cli.stripe_secret_key, cli.stripe_publishable_key) {
        (Some(secret_key), Some(publishable_key)) => {
            let url = match cli.stripe_url {
                Some(url) => {
                    warn!("taking Stripe payments with {url} instead of Stripe");
                    url
                }
                None => stripe::URL.to_string(),
            };
            let stripe = Stripe::new(http_client(), url, secret_key, publishable_key);
            info!(
                "taking Stripe payments in {} mode",
                if stripe.is_test() { "test" } else { "live" }
            );
            Some(stripe)
        }
        _ => {
            warn!("no Stripe keys, Stripe payments are unavailable");
            None
        }
    };
    let storage = match (
        cli.storage_s3_url,
        cli.storage_s3_bucket,
        cli.storage_s3_access_key_id,
        cli.storage_s3_secret_access_key,
        cli.storage_url,
    ) {
        (
            Some(url),
            Some(bucket),
            Some(access_key_id),
            Some(secret_access_key),
            Some(public_url),
        ) => {
            info!("storing files in {bucket} at {url}");
            Some(Storage::s3(
                http_client(),
                Config {
                    url,
                    bucket,
                    region: cli.storage_s3_region,
                    access_key_id,
                    secret_access_key,
                    public_url,
                },
            )?)
        }
        _ => {
            if storage_dir.is_none() {
                warn!("no storage, Moblin can't send place pictures");
            }
            storage_dir
        }
    };
    let api = Arc::new(Api {
        remote_control,
        pages,
        places,
        live: Live::new(database.clone()),
        auto_clips: AutoClips::new(database.clone()),
        paypal,
        stripe,
        youtube: YouTube::new(
            http_client(),
            cli.youtube_url
                .inspect(|url| warn!("looking videos up at {url} instead of YouTube"))
                .unwrap_or_else(|| youtube::URL.to_string()),
        ),
        storage,
        orders: Orders::new(database.clone(), Duration::from_secs(cli.payment_deadline)),
        allowances: Allowances::new(database.clone()),
        deliveries,
        auth,
        accounts,
        apps: Apps::new(database.clone()),
        backups: backups::Backups::new(database.clone()),
        access,
        counters,
        database,
        admins: cli.admins,
        twitch_extension_client_id: cli.twitch_extension_client_id,
        started: crate::deliveries::now(),
        tests: Mutex::default(),
        lookups: Mutex::default(),
        tool_calls: Mutex::default(),
        page_turns: Mutex::default(),
        restores: Mutex::default(),
        kick_thumbnails: Mutex::default(),
        requests: Requests::default(),
        cpu: Cpu::new(),
        stopping: tokio::sync::watch::channel(false).0,
        timing: Timing {
            delivery_retry: Duration::from_secs(cli.delivery_retry_interval),
            access_recheck: Duration::from_secs(cli.access_recheck_interval),
            settle: Duration::from_secs(cli.settle_interval),
            moblin_answer: Duration::from_secs(cli.moblin_answer_timeout),
            live: Duration::from_secs(cli.live_interval),
            clips: Duration::from_secs(cli.clips_interval),
            snapshots: Duration::from_secs(cli.snapshots_interval),
        },
    });
    tokio::spawn({
        let api = api.clone();
        async move {
            api.deliveries
                .run(&api.remote_control, api.timing.delivery_retry)
                .await
        }
    });
    tokio::spawn(api::settle_orders(api.clone()));
    tokio::spawn(api::watch_live(api.clone()));
    tokio::spawn(api::watch_clips(api.clone()));
    tokio::spawn(api::watch_snapshots(api.clone()));
    tokio::spawn({
        let api = api.clone();
        async move {
            api::add_kick_thumbnails(api.clone(), Duration::from_secs(1)).await;
            api::add_pictures(api, Duration::from_secs(1)).await;
        }
    });
    tokio::spawn({
        let api = api.clone();
        async move { api.cpu.run().await }
    });
    let listener = TcpListener::bind(cli.listen)
        .await
        .with_context(|| format!("failed to listen on {}", cli.listen))?;
    info!("listening on http://{}", cli.listen);
    serve(listener, api::router(api.clone()), async move {
        shutdown_signal().await;
        api.stopping.send_replace(true);
    })
    .await?;
    info!("stopped");
    Ok(())
}

async fn serve(
    listener: TcpListener,
    router: Router,
    shutdown: impl Future<Output = ()> + Send + 'static,
) -> Result<()> {
    axum::serve(listener, router)
        .with_graceful_shutdown(shutdown)
        .await?;
    Ok(())
}

async fn shutdown_signal() {
    let mut terminate = match signal(SignalKind::terminate()) {
        Ok(terminate) => terminate,
        Err(error) => {
            warn!("not listening for SIGTERM: {error}");
            std::future::pending().await
        }
    };
    tokio::select! {
        _ = tokio::signal::ctrl_c() => {}
        _ = terminate.recv() => {}
    }
    info!("shutting down, finishing the requests in flight");
}

#[cfg(test)]
#[path = "tests/main.rs"]
mod tests;
