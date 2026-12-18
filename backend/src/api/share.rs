use std::sync::Arc;

use axum::extract::{Query, State};
use axum::http::Uri;
use axum::response::Html;

use crate::accounts::{Account, Platform};
use crate::pages::Look;
use crate::places::NewPlace;

use super::*;

struct Preview {
    title: String,
    image: String,
    large: bool,
}

fn escape(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
}

fn logo(api: &Api) -> String {
    format!("{}/logos/og-image.png", api.auth.frontend_url)
}

fn moblin(api: &Api) -> Preview {
    Preview {
        title: "Moblin".to_string(),
        image: logo(api),
        large: false,
    }
}

fn everyone(api: &Api) -> Preview {
    Preview {
        title: "All streamers' travels – Moblin".to_string(),
        image: logo(api),
        large: false,
    }
}

fn travels(api: &Api, account: &Account, look: &Look) -> Preview {
    let name = account.shown_name();
    let (image, large) = match (&look.image, account.avatar()) {
        (Some(version), _) => (
            format!(
                "{}/pages/{}/image?v={version}",
                api.auth.backend_url, account.page_id
            ),
            true,
        ),
        (None, Some(avatar)) => (avatar.to_string(), false),
        (None, None) => (logo(api), false),
    };
    Preview {
        title: format!("{name}'s travels – Moblin"),
        image,
        large,
    }
}

fn place(
    api: &Api,
    account: &Account,
    look: &Look,
    place: NewPlace,
    spot: Option<&str>,
) -> Preview {
    let streamer = travels(api, account, look);
    let spot = spot
        .and_then(|spot| spot.parse::<usize>().ok())
        .and_then(|spot| place.spots.get(spot));
    let name = match spot.and_then(|spot| spot.name.as_deref()) {
        Some(spot) => format!("{spot} – {}", place.name),
        None => place.name.clone(),
    };
    let picture = spot.and_then(|spot| spot.picture.clone()).or(place.picture);
    Preview {
        title: format!("{name} – {}'s travels", account.shown_name()),
        large: picture.is_some() || streamer.large,
        image: picture.unwrap_or(streamer.image),
    }
}

fn opened(api: &Api, page: &str, opened: &[&str]) -> Option<Preview> {
    let [id, rest @ ..] = opened else {
        return None;
    };
    let (account, look) = api.accounts.page(page)?;
    let found = api.places.public(page, id)?;
    Some(place(api, &account, &look, found, rest.first().copied()))
}

fn streamer(api: &Api, page: &str, place: &[&str]) -> Option<Preview> {
    opened(api, page, place).or_else(|| {
        let (account, look) = api.accounts.page(page)?;
        Some(travels(api, &account, &look))
    })
}

fn preview(api: &Api, path: &str, place: &str) -> Preview {
    let segments: Vec<&str> = path.split('/').filter(|part| !part.is_empty()).collect();
    let place: Vec<&str> = place.split('/').filter(|part| !part.is_empty()).collect();
    let found = match segments.as_slice() {
        ["travels"] => Some(match place.as_slice() {
            [page, rest @ ..] => opened(api, page, rest).unwrap_or_else(|| everyone(api)),
            [] => everyone(api),
        }),
        [handle, "travels"] => api
            .accounts
            .page_of_handle(handle)
            .and_then(|page| streamer(api, &page, &place)),
        [platform, login, "travels"] => Platform::parse(platform)
            .and_then(|platform| api.accounts.page_of_login(platform, login))
            .and_then(|page| streamer(api, &page, &place)),
        _ => None,
    };
    found.unwrap_or_else(|| moblin(api))
}

fn page(preview: &Preview, target: &str) -> String {
    let title = escape(&preview.title);
    let image = escape(&preview.image);
    let card = if preview.large {
        "summary_large_image"
    } else {
        "summary"
    };
    let href = escape(target);
    let script = serde_json::to_string(target)
        .unwrap()
        .replace('<', "\\u003c");
    format!(
        r#"<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="color-scheme" content="dark light" />
    <title>{title}</title>
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Moblin" />
    <meta property="og:title" content="{title}" />
    <meta property="og:image" content="{image}" />
    <meta name="twitter:card" content="{card}" />
    <script>location.replace({script});</script>
  </head>
  <body>
    <a href="{href}">{title}</a>
  </body>
</html>
"#
    )
}

pub(super) async fn handle_share(
    State(api): State<Arc<Api>>,
    uri: Uri,
    Query(query): Query<Vec<(String, String)>>,
) -> Html<String> {
    let path = match uri.path().strip_prefix("/share") {
        Some("") | None => "/",
        Some(path) => path,
    };
    let opened = query
        .iter()
        .find(|(key, _)| key == "place")
        .map(|(_, value)| value.as_str())
        .filter(|value| {
            value
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '/'))
        })
        .unwrap_or("");
    let rest: Vec<&str> = uri
        .query()
        .unwrap_or("")
        .split('&')
        .filter(|pair| !pair.is_empty() && pair.split('=').next() != Some("place"))
        .collect();
    let mut target = format!("{}{path}", api.auth.frontend_url);
    if !rest.is_empty() {
        target = format!("{target}?{}", rest.join("&"));
    }
    if !opened.is_empty() {
        target = format!("{target}#{opened}");
    }
    Html(page(&preview(&api, path, opened), &target))
}

#[cfg(test)]
#[path = "tests/share.rs"]
mod tests;
