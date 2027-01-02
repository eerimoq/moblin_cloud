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
mod s3;
mod storage;
mod stripe;
mod subscribers;
mod tool_calls;
mod traffic;
mod youtube;
mod zones;

use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use anyhow::{Context, Result, bail};
use axum::Router;
use clap::Parser;
use log::{info, warn};
use reqwest::{Client, Url};
use rusty_s3::Credentials;
use tokio::net::TcpListener;
use tokio::signal::unix::{SignalKind, signal};

use crate::access::SignInAccess;
use crate::accounts::Accounts;
use crate::api::{Api, Timing};
use crate::apps::Apps;
use crate::auth::{Auth, GoogleApp, KickApp, OAuthApp};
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
use crate::s3::S3;
use crate::storage::{Location, Storage};
use crate::stripe::Stripe;
use crate::subscribers::Allowances;
use crate::tool_calls::ToolCalls;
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
    /// Google OAuth client ID.
    #[arg(long, env = "GOOGLE_CLIENT_ID", requires = "google_client_secret")]
    google_client_id: Option<String>,
    /// Google OAuth client secret.
    #[arg(
        long,
        env = "GOOGLE_CLIENT_SECRET",
        hide_env_values = true,
        requires = "google_client_id"
    )]
    google_client_secret: Option<String>,
    /// SQLite database.
    #[arg(long, env = "DATABASE")]
    database: PathBuf,
    /// Directory or s3://<bucket>/<prefix> to keep uploaded files in. They are kept in the
    /// database without it.
    #[arg(long, env = "STORAGE")]
    storage: Option<Location>,
    /// Region of the S3 bucket.
    #[arg(long, env = "S3_REGION")]
    s3_region: Option<String>,
    /// URL of the S3 API, for S3 compatible storage. AWS without it.
    #[arg(long, env = "S3_ENDPOINT", value_name = "URL")]
    s3_endpoint: Option<Url>,
    /// S3 access key ID.
    #[arg(long, env = "S3_ACCESS_KEY_ID")]
    s3_access_key_id: Option<String>,
    /// S3 secret access key.
    #[arg(long, env = "S3_SECRET_ACCESS_KEY", hide_env_values = true)]
    s3_secret_access_key: Option<String>,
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
    /// Base URL of the OAuth endpoints to sign in with instead of Google's, for a fake Google in
    /// development and tests. No client ID and secret are needed to sign in then.
    #[arg(long, value_name = "URL")]
    google_sign_in_url: Option<String>,
    /// twitch:<Twitch user ID>, kick:<Kick user ID> or google:<Google user ID> (a bare ID is a
    /// Twitch one) of the accounts allowed to see the admin page.
    #[arg(long, env = "ADMINS", value_delimiter = ',', value_parser = accounts::admin_key_of)]
    admins: Vec<String>,
    /// Deprecated and ignored: premium accounts are made premium on the admin page.
    #[arg(long, env = "PREMIUM_ACCOUNTS", value_name = "IGNORED")]
    premium_accounts: Option<String>,
    #[arg(long, hide = true, value_name = "SECONDS", default_value_t = payments::DEADLINE.as_secs(), value_parser = clap::value_parser!(u64).range(1..))]
    payment_deadline: u64,
    #[arg(long, hide = true, value_name = "MILLISECONDS", default_value_t = Timing::default().settle.as_millis() as u64, value_parser = clap::value_parser!(u64).range(1..))]
    settle_interval: u64,
    #[arg(long, hide = true, value_name = "MILLISECONDS", default_value_t = Timing::default().delivery_retry.as_millis() as u64, value_parser = clap::value_parser!(u64).range(1..))]
    delivery_retry_interval: u64,
    #[arg(long, hide = true, value_name = "MILLISECONDS", default_value_t = Timing::default().access_recheck.as_millis() as u64, value_parser = clap::value_parser!(u64).range(1..))]
    access_recheck_interval: u64,
    #[arg(long, hide = true, value_name = "MILLISECONDS", default_value_t = Timing::default().moblin_answer.as_millis() as u64, value_parser = clap::value_parser!(u64).range(1..))]
    moblin_answer_timeout: u64,
    #[arg(long, hide = true, value_name = "MILLISECONDS", default_value_t = Timing::default().live.as_millis() as u64, value_parser = clap::value_parser!(u64).range(1..))]
    live_interval: u64,
    #[arg(long, hide = true, value_name = "MILLISECONDS", default_value_t = Timing::default().clips.as_millis() as u64, value_parser = clap::value_parser!(u64).range(1..))]
    clips_interval: u64,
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
    let google_app = match (
        cli.google_client_id,
        cli.google_client_secret,
        &cli.google_sign_in_url,
    ) {
        (client_id, client_secret, Some(url)) => {
            warn!("signing in with {url} instead of Google");
            Some(GoogleApp::at(
                url,
                client_id.unwrap_or_default(),
                client_secret.unwrap_or_default(),
            ))
        }
        (Some(client_id), Some(client_secret), None) => {
            Some(GoogleApp::google(client_id, client_secret))
        }
        _ => {
            warn!("no Google client ID and secret, not signing in with Google");
            None
        }
    };
    if cli.session_secret.is_none() {
        warn!("no session secret, signing everyone out on restart");
    }
    let auth = Auth::new(
        http_client(),
        cli.backend_url,
        cli.frontend_url,
        twitch_app,
        kick_app,
        google_app,
        cli.session_secret.as_deref(),
    )?;
    let database = Database::open(&cli.database)?;
    let accounts = Accounts::new(database.clone());
    let access = SignInAccess::new(database.clone());
    if access.restricted() {
        info!("only letting allowed accounts sign in");
    }
    let remote_control = Streamers::new(Duration::from_secs(60));
    let storage = match &cli.storage {
        Some(Location::Directory(root)) => {
            info!("keeping uploaded files in {}", root.display());
            Some(Storage::open(root).await?)
        }
        Some(Location::Bucket { name, prefix }) => {
            info!("keeping uploaded files in s3://{name}/{prefix}");
            let given = |value: &Option<String>| value.clone().filter(|value| !value.is_empty());
            let (Some(region), Some(key), Some(secret)) = (
                given(&cli.s3_region),
                given(&cli.s3_access_key_id),
                given(&cli.s3_secret_access_key),
            ) else {
                let missing = [
                    ("--s3-region", &cli.s3_region),
                    ("--s3-access-key-id", &cli.s3_access_key_id),
                    ("--s3-secret-access-key", &cli.s3_secret_access_key),
                ]
                .into_iter()
                .filter(|(_, value)| given(value).is_none())
                .map(|(option, _)| option)
                .collect::<Vec<_>>();
                bail!("an s3:// storage also needs {}", missing.join(", "));
            };
            let s3 = S3::new(
                http_client(),
                cli.s3_endpoint,
                region,
                name.clone(),
                prefix,
                Credentials::new(key, secret),
            )?;
            Some(Storage::open_bucket(s3).await?)
        }
        None => None,
    };
    let pages = Pages::new(database.clone(), storage);
    if let Err(error) = pages.prepare_images().await {
        warn!("failed to prepare the banner images: {error:#}");
    }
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
        started: crate::deliveries::now(),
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
        timing: Timing {
            delivery_retry: Duration::from_millis(cli.delivery_retry_interval),
            access_recheck: Duration::from_millis(cli.access_recheck_interval),
            settle: Duration::from_millis(cli.settle_interval),
            moblin_answer: Duration::from_millis(cli.moblin_answer_timeout),
            live: Duration::from_millis(cli.live_interval),
            clips: Duration::from_millis(cli.clips_interval),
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
