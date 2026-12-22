use axum::http::StatusCode;
use serde_json::json;

use crate::api::Api;
use crate::api::test_utils::*;

async fn share(address: &str, path: &str) -> String {
    let response = reqwest::get(format!("http://{address}{path}"))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response.headers()["content-type"],
        "text/html; charset=utf-8"
    );
    response.text().await.unwrap()
}

fn meta(page: &str, property: &str) -> String {
    let start = format!("{property}\" content=\"");
    let at = page
        .find(&start)
        .unwrap_or_else(|| panic!("{property} in {page}"))
        + start.len();
    page[at..at + page[at..].find('"').unwrap()].to_string()
}

fn target(page: &str) -> String {
    let start = "location.replace(";
    let at = page.find(start).unwrap() + start.len();
    serde_json::from_str(&page[at..at + page[at..].find(')').unwrap()]).unwrap()
}

fn add(api: &Api, page: &str, place: serde_json::Value, public: bool) -> String {
    let added = api
        .places
        .add(page, serde_json::from_value(place).unwrap())
        .unwrap();
    if public {
        api.places
            .publish(page, std::slice::from_ref(&added.id), true)
            .unwrap();
    }
    added.id
}

#[tokio::test]
async fn a_shared_place_is_previewed_and_opened_on_the_map_it_was_shared_from() {
    let (address, api) = start_api(None).await;
    let (_, _, page_id) = streamer(&api);
    let id = add(
        &api,
        &page_id,
        json!({
            "latitude": 32.72,
            "longitude": -117.16,
            "name": "San Diego <TwitchCon>",
            "date": "2025-06-01",
                        "picture": "https://example.com/square.jpg",
            "spots": [
                {"latitude": 32.71, "longitude": -117.16, "name": "Gaslamp", "picture": "https://example.com/gaslamp.jpg"},
                {"latitude": 32.70, "longitude": -117.17}
            ]
        }),
        true,
    );
    let page = share(
        &address,
        &format!("/share/travels/?sort=updated&map=19/32.71594/-117.16392&place={page_id}/{id}"),
    )
    .await;
    assert_eq!(
        meta(&page, "og:title"),
        "San Diego &lt;TwitchCon&gt; – erik&#39;s travels"
    );
    assert_eq!(meta(&page, "og:image"), "https://example.com/square.jpg");
    assert_eq!(meta(&page, "twitter:card"), "summary_large_image");
    assert_eq!(
        target(&page),
        format!(
            "https://cloud.moblin.app/travels/?sort=updated&map=19/32.71594/-117.16392#{page_id}/{id}"
        )
    );
    let page = share(
        &address,
        &format!("/share/erik/travels?place={id}/0&tag=a&tag=b"),
    )
    .await;
    assert_eq!(
        meta(&page, "og:title"),
        "Gaslamp – San Diego &lt;TwitchCon&gt; – erik&#39;s travels"
    );
    assert_eq!(meta(&page, "og:image"), "https://example.com/gaslamp.jpg");
    assert_eq!(
        target(&page),
        format!("https://cloud.moblin.app/erik/travels?tag=a&tag=b#{id}/0")
    );
    let page = share(
        &address,
        &format!("/share/twitch/erik/travels?place={id}/1"),
    )
    .await;
    assert_eq!(
        meta(&page, "og:title"),
        "San Diego &lt;TwitchCon&gt; – erik&#39;s travels"
    );
    assert_eq!(meta(&page, "og:image"), "https://example.com/square.jpg");
    assert_eq!(
        target(&page),
        format!("https://cloud.moblin.app/twitch/erik/travels#{id}/1")
    );
}

#[tokio::test]
async fn a_private_or_unknown_place_previews_only_the_map() {
    let (address, api) = start_api(None).await;
    let (_, _, page_id) = streamer(&api);
    let id = add(
        &api,
        &page_id,
        json!({"latitude": 59.33, "longitude": 18.07, "name": "Secret", "text": "Not yet"}),
        false,
    );
    let page = share(&address, &format!("/share/erik/travels?place={id}")).await;
    assert!(
        !page.contains("Secret") && !page.contains("Not yet"),
        "{page}"
    );
    assert_eq!(meta(&page, "og:title"), "erik&#39;s travels – Moblin");
    assert_eq!(
        meta(&page, "og:image"),
        "https://cloud.moblin.app/logos/og-image.png"
    );
    assert_eq!(meta(&page, "twitter:card"), "summary");
    let page = share(&address, &format!("/share/travels/?place={page_id}/{id}")).await;
    assert_eq!(
        meta(&page, "og:title"),
        "All streamers&#39; travels – Moblin"
    );
    assert_eq!(
        target(&page),
        format!("https://cloud.moblin.app/travels/#{page_id}/{id}")
    );
    let page = share(&address, "/share/nobody/travels").await;
    assert_eq!(meta(&page, "og:title"), "Moblin");
}

#[tokio::test]
async fn a_shared_link_only_ever_leads_to_the_frontend() {
    let (address, _) = start_api(None).await;
    let page = share(&address, "/share//example.com/?place=%22%3E%3Cscript%3E").await;
    assert_eq!(target(&page), "https://cloud.moblin.app//example.com/");
    let page = share(&address, "/share/travels/?x=%3C/script%3E").await;
    assert_eq!(
        target(&page),
        "https://cloud.moblin.app/travels/?x=%3C/script%3E"
    );
    let page = share(&address, "/share").await;
    assert_eq!(target(&page), "https://cloud.moblin.app/");
}
