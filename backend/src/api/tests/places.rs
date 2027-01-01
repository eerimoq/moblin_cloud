use axum::http::StatusCode;
use serde_json::{Value, json};

use crate::accounts::{Permission, Platform};
use crate::api::test_utils::*;

async fn post(
    address: &str,
    session: Option<&str>,
    path: &str,
    body: &Value,
) -> (StatusCode, Value) {
    let mut request = reqwest::Client::new()
        .post(format!("http://{address}/account/pages/{path}"))
        .json(body);
    if let Some(session) = session {
        request = request.bearer_auth(session);
    }
    let response = request.send().await.unwrap();
    let status = response.status();
    let text = response.text().await.unwrap();
    (
        status,
        serde_json::from_str(&text).unwrap_or(Value::String(text)),
    )
}

async fn places(address: &str, page_id: &str) -> Value {
    let (status, body) = get_json(address, &format!("/pages/{page_id}/places")).await;
    assert_eq!(status, StatusCode::OK);
    let mut places = body["places"].clone();
    for place in places.as_array_mut().unwrap() {
        let updated = place.as_object_mut().unwrap().remove("updatedAt").unwrap();
        assert!(updated.is_u64());
    }
    places
}

async fn own(address: &str, session: Option<&str>, page_id: &str) -> (StatusCode, Value) {
    let mut request =
        reqwest::Client::new().get(format!("http://{address}/account/pages/{page_id}/places"));
    if let Some(session) = session {
        request = request.bearer_auth(session);
    }
    let response = request.send().await.unwrap();
    let status = response.status();
    let mut places = response.json::<Value>().await.unwrap_or_default()["places"].take();
    for place in places.as_array_mut().into_iter().flatten() {
        place.as_object_mut().unwrap().remove("updatedAt");
    }
    (status, places)
}

fn stockholm() -> Value {
    json!({
        "latitude": 59.33,
        "longitude": 18.07,
        "name": "Stockholm",
        "date": "2025-06-01",
        "endDate": "2025-06-03",
        "text": "Midsummer",
        "picture": "https://example.com/square.jpg",
        "links": [
            {"url": "https://youtu.be/dQw4w9WgXcQ", "spot": 0},
            {"url": "https://example.com/harbour.jpg", "description": "The harbour"}
        ],
        "spots": [{"latitude": 59.32, "longitude": 18.09, "name": "Skeppsholmen", "picture": "https://example.com/island.jpg"}],
        "tags": ["midsummer", "old town"]
    })
}

#[tokio::test]
async fn live_premium_streamers_are_on_the_map_at_their_place_around_today() {
    let twitch = start_twitch().await;
    let (address, api) = start_api_with(None, None, Some(twitch_app(&twitch)), None, None).await;
    let (_, _, page_id) = streamer(&api);
    let bob = create_account(&api, "9", "Bob", "bob");
    let offline = create_account(&api, "7", "Offline", "offline");
    let now = crate::deliveries::now();
    let today = crate::live::day(now);
    let mut place_ids = Vec::new();
    for (account, page) in [
        ("1", &page_id),
        ("9", &bob.page_id),
        ("7", &offline.page_id),
    ] {
        api.accounts.set_premium(account, true).unwrap();
        let place = api
            .places
            .add(
                page,
                serde_json::from_value(json!({
                    "latitude": 59.33,
                    "longitude": 18.07,
                    "name": "Stockholm",
                    "date": today,
                    "picture": "https://example.com/square.jpg",
                }))
                .unwrap(),
            )
            .unwrap();
        api.places
            .publish(page, std::slice::from_ref(&place.id), true)
            .unwrap();
        place_ids.push(place.id);
    }
    let (status, body) = get_json(&address, "/places/live").await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body, json!({"streams": [], "streamers": {}}));
    api.live
        .check(&api.auth, now, &api.remote_control.live())
        .await;
    let response = reqwest::get(format!("http://{address}/places/live"))
        .await
        .unwrap();
    assert_eq!(response.headers()["cache-control"], "public, max-age=60");
    let body: Value = response.json().await.unwrap();
    assert_eq!(
        body["streams"],
        json!([
            {
                "page": bob.page_id,
                "place": place_ids[1],
                "name": "Stockholm",
                "picture": "https://example.com/square.jpg",
                "latitude": 59.33,
                "longitude": 18.07,
                "platform": "twitch",
                "login": "bob",
                "title": "Chatting",
                "viewers": 300,
                "startedAt": "2026-12-17T09:00:00Z",
                "tags": [],
                "date": today,
            },
            {
                "page": page_id,
                "place": place_ids[0],
                "name": "Stockholm",
                "picture": "https://example.com/square.jpg",
                "latitude": 59.33,
                "longitude": 18.07,
                "platform": "twitch",
                "login": "erik",
                "title": "Walking in Stockholm",
                "viewers": 120,
                "startedAt": "2026-12-17T10:00:00Z",
                "thumbnail": "https://static-cdn.jtvnw.net/previews-ttv/live_user_erik-440x248.jpg",
                "tags": [],
                "date": today,
            },
        ])
    );
    assert_eq!(body["streamers"][&page_id]["handle"], "erik");
    assert_eq!(body["streamers"].as_object().unwrap().len(), 2);
    api.accounts.set_premium("1", false).unwrap();
    api.live
        .check(&api.auth, now, &api.remote_control.live())
        .await;
    let (_, body) = get_json(&address, "/places/live").await;
    assert_eq!(body["streams"][0]["login"], "bob");
    assert_eq!(body["streams"].as_array().unwrap().len(), 1);
}

#[tokio::test]
async fn a_streamer_whose_moblin_says_it_is_live_is_on_the_map_until_it_says_it_ended() {
    let (address, api) = start_api(None).await;
    let (_, moblin_cloud_key, page_id) = streamer(&api);
    let now = crate::deliveries::now();
    let place = api
        .places
        .add(
            &page_id,
            serde_json::from_value(json!({
                "latitude": 59.33,
                "longitude": 18.07,
                "name": "Stockholm",
                "date": crate::live::day(now),
            }))
            .unwrap(),
        )
        .unwrap();
    api.places
        .publish(&page_id, std::slice::from_ref(&place.id), true)
        .unwrap();
    let live = async || {
        api.live
            .check(&api.auth, now, &api.remote_control.live())
            .await;
        get_json(&address, "/places/live").await.1["streams"].clone()
    };
    let mut socket = connect(&address, &moblin_cloud_key).await;
    assert_eq!(live().await, json!([]));
    send_event(&mut socket, json!({"live": {"on": true}})).await;
    ponged(&mut socket).await;
    let streams = live().await;
    assert_eq!(streams.as_array().unwrap().len(), 1);
    assert_eq!(streams[0]["place"], place.id);
    assert_eq!(streams[0]["platform"], "twitch");
    assert_eq!(streams[0]["login"], "erik");
    assert_eq!(streams[0]["title"], "");
    assert_eq!(streams[0]["viewers"], 0);
    let started = streams[0]["startedAt"].clone();
    send_event(&mut socket, json!({"live": {"on": true}})).await;
    ponged(&mut socket).await;
    assert_eq!(live().await[0]["startedAt"], started);
    let mut again = connect(&address, &moblin_cloud_key).await;
    assert_eq!(live().await[0]["startedAt"], started);
    send_event(&mut again, json!({"live": {"on": false}})).await;
    ponged(&mut again).await;
    assert_eq!(live().await, json!([]));
}

#[tokio::test]
async fn premium_streamers_who_turn_it_on_get_their_clips_on_their_places_around_today() {
    let (address, api) = start_clips().await;
    let (session, _, page_id) = streamer(&api);
    let path = format!("{page_id}/places/auto-clips");
    let today = crate::live::day(crate::deliveries::now());
    let place = api
        .places
        .create(
            &page_id,
            serde_json::from_value(json!({
                "latitude": 59.33,
                "longitude": 18.07,
                "name": "Stockholm",
                "date": today,
            }))
            .unwrap(),
            true,
        )
        .unwrap();
    assert_eq!(
        post(&address, Some(&session), &path, &json!({"enabled": true})).await,
        (
            StatusCode::FORBIDDEN,
            json!("Adding clips automatically is only for premium accounts.")
        )
    );
    assert_eq!(account_of(&address, &session).await["autoClips"], false);
    api.accounts.set_premium("1", true).unwrap();
    assert_eq!(
        post(&address, Some(&session), &path, &json!({"enabled": true})).await,
        (StatusCode::OK, json!({"autoClips": true}))
    );
    assert_eq!(account_of(&address, &session).await["autoClips"], true);
    let mut found = Value::Null;
    for _ in 0..100 {
        found = own(&address, Some(&session), &page_id).await.1;
        if found[0]["links"] != json!([]) {
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(20)).await;
    }
    assert_eq!(found[0]["id"], place.id);
    assert_eq!(
        found[0]["links"],
        json!([
            {"url": "https://clips.twitch.tv/Starred-4", "description": "Starred"},
            {"url": "https://clips.twitch.tv/Popular-2", "description": "Popular"},
            {"url": "https://clips.twitch.tv/Quiet-1", "description": "Quiet"},
        ])
    );
    assert_eq!(
        found[0]["picture"],
        "https://static-cdn.jtvnw.net/starred.jpg"
    );
    api.accounts.set_premium("1", false).unwrap();
    assert_eq!(
        post(&address, Some(&session), &path, &json!({"enabled": false})).await,
        (StatusCode::OK, json!({"autoClips": false}))
    );
    assert_eq!(
        post(&address, None, &path, &json!({"enabled": false}))
            .await
            .0,
        StatusCode::UNAUTHORIZED
    );
}

#[tokio::test]
async fn clips_are_only_added_from_a_twitch_channel() {
    let (address, api) = start_clips().await;
    let account = api
        .accounts
        .signed_in(
            &crate::accounts::Identity::kick("5", "Kicker", "kicker"),
            "kick5".to_string(),
            api.remote_control.new_page_id().unwrap(),
            api.remote_control.new_moblin_cloud_key(),
        )
        .unwrap();
    api.accounts.set_premium("kick5", true).unwrap();
    let session = api.auth.session("kick5", 0);
    assert_eq!(
        post(
            &address,
            Some(&session),
            &format!("{}/places/auto-clips", account.page_id),
            &json!({"enabled": true})
        )
        .await,
        (
            StatusCode::UNPROCESSABLE_ENTITY,
            json!("Clips are only added from a Twitch channel. Link your Twitch account first.")
        )
    );
}

#[tokio::test]
async fn the_dashboard_has_the_current_place() {
    let (address, api) = start_api(None).await;
    let (session, _, page_id) = streamer(&api);
    let current = || async {
        let response = get_as(
            &address,
            &session,
            &format!("/account/pages/{page_id}/places"),
        )
        .await;
        response.json::<Value>().await.unwrap()["current"].take()
    };
    let path = format!("{page_id}/places");
    post(&address, Some(&session), &path, &stockholm()).await;
    assert_eq!(current().await, Value::Null);
    let mut place = stockholm();
    let now = crate::deliveries::now();
    place["date"] = json!(crate::live::day(now));
    place["endDate"] = json!(crate::live::day(now + 24 * 60 * 60));
    let (_, added) = post(&address, Some(&session), &path, &place).await;
    assert_eq!(current().await, Value::Null);
    let id = added["id"].as_str().unwrap().to_string();
    api.places.publish(&page_id, &[id], true).unwrap();
    assert_eq!(current().await, added["id"]);
}

#[tokio::test]
async fn places_are_added_updated_and_removed() {
    let (address, api) = start_api(None).await;
    let (session, _, page_id) = streamer(&api);
    assert_eq!(places(&address, &page_id).await, json!([]));
    let (_, profile) = get_json(&address, &format!("/pages/{page_id}")).await;
    assert_eq!(profile["map"], false);
    let mut events = Events::open(
        &reqwest::Client::new(),
        &format!("http://{address}/pages/{page_id}/events"),
        &session,
    )
    .await;
    let (status, added) = post(
        &address,
        Some(&session),
        &format!("{page_id}/places"),
        &stockholm(),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(events.next().await.0, "page");
    let id = added["id"].as_str().unwrap().to_string();
    let mut expected = stockholm();
    expected["id"] = json!(id);
    let mut private = expected.clone();
    private["public"] = json!(false);
    assert_eq!(added, private);
    assert_eq!(places(&address, &page_id).await, json!([]));
    assert_eq!(
        own(&address, Some(&session), &page_id).await,
        (StatusCode::OK, json!([private]))
    );
    let (_, profile) = get_json(&address, &format!("/pages/{page_id}")).await;
    assert_eq!(profile["map"], false);
    let publish = format!("{page_id}/places/publish");
    let (status, _) = post(
        &address,
        Some(&session),
        &publish,
        &json!({"places": [id, "gone"], "public": true}),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(events.next().await.0, "page");
    assert_eq!(places(&address, &page_id).await, json!([expected]));
    let mut public = expected.clone();
    public["public"] = json!(true);
    assert_eq!(
        own(&address, Some(&session), &page_id).await.1,
        json!([public])
    );
    let (_, profile) = get_json(&address, &format!("/pages/{page_id}")).await;
    assert_eq!(profile["map"], true);
    let (_, world) = get_json(&address, "/places/tiles/0/0/0").await;
    assert_eq!(world["places"][0]["id"], id);
    let (status, _) = post(
        &address,
        Some(&session),
        &publish,
        &json!({"places": [id], "public": false}),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(events.next().await.0, "page");
    assert_eq!(places(&address, &page_id).await, json!([]));
    let (_, profile) = get_json(&address, &format!("/pages/{page_id}")).await;
    assert_eq!(profile["map"], false);
    post(
        &address,
        Some(&session),
        &publish,
        &json!({"places": [id], "public": true}),
    )
    .await;
    assert_eq!(events.next().await.0, "page");
    let oslo =
        json!({"latitude": 59.91, "longitude": 10.75, "name": " Oslo ", "date": "2025-06-05"});
    let undated = json!({"latitude": 59.91, "longitude": 10.75, "name": "Oslo"});
    let (status, text) = post(
        &address,
        Some(&session),
        &format!("{page_id}/places/{id}"),
        &undated,
    )
    .await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(text, "A published place needs a date.");
    let (status, updated) = post(
        &address,
        Some(&session),
        &format!("{page_id}/places/{id}"),
        &oslo,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(events.next().await.0, "page");
    assert_eq!(
        updated,
        json!({"id": id, "public": true, "latitude": 59.91, "longitude": 10.75, "name": "Oslo", "date": "2025-06-05", "picture": null, "links": [], "spots": [], "tags": []})
    );
    assert_eq!(
        own(&address, Some(&session), &page_id).await.1,
        json!([updated])
    );
    let (status, _) = post(
        &address,
        Some(&session),
        &format!("{page_id}/places/{id}/remove"),
        &json!({}),
    )
    .await;
    assert_eq!(status, StatusCode::NO_CONTENT);
    assert_eq!(events.next().await.0, "page");
    assert_eq!(places(&address, &page_id).await, json!([]));
    let (status, text) = post(
        &address,
        Some(&session),
        &format!("{page_id}/places/{id}/remove"),
        &json!({}),
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(text, "This place is no longer on the map.");
    let (status, _) = post(
        &address,
        Some(&session),
        &format!("{page_id}/places/{id}"),
        &oslo,
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn invalid_places_are_refused() {
    let (address, api) = start_api(None).await;
    let (session, _, page_id) = streamer(&api);
    let path = format!("{page_id}/places");
    let mut unnamed = stockholm();
    unnamed["name"] = json!("  ");
    let mut plain = stockholm();
    plain["links"] = json!([{"url": "http://example.com/a.jpg"}]);
    let mut halved = stockholm();
    halved["links"] = json!([{"url": "https://example.com/a.jpg", "spot": 1}]);
    let mut far = stockholm();
    far["latitude"] = json!(91);
    let mut filmed = stockholm();
    filmed["picture"] = json!("https://youtu.be/dQw4w9WgXcQ");
    for body in [unnamed, plain, halved, far, filmed] {
        let (status, text) = post(&address, Some(&session), &path, &body).await;
        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
        assert_eq!(
            text,
            "A place needs a name of at most 100 characters, its links must start with https://, its picture must be a link to an image and it takes at most 10 tags of at most 30 characters."
        );
    }
    let mut large = stockholm();
    large["text"] = json!("x".repeat(20_000));
    assert_eq!(
        post(&address, Some(&session), &path, &large).await.0,
        StatusCode::PAYLOAD_TOO_LARGE
    );
    assert_eq!(places(&address, &page_id).await, json!([]));
    assert_eq!(
        get_json(&address, "/pages/nobody/places").await.0,
        StatusCode::NOT_FOUND
    );
}

#[tokio::test]
async fn only_the_streamer_and_editing_assistants_change_places() {
    let (address, api) = start_api(None).await;
    let (session, _, page_id) = streamer(&api);
    create_account(&api, "2", "Other", "other");
    let other = api.auth.session("2", 0);
    let path = format!("{page_id}/places");
    assert_eq!(
        post(&address, None, &path, &stockholm()).await.0,
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(
        post(&address, Some(&other), &path, &stockholm()).await.0,
        StatusCode::FORBIDDEN
    );
    add_assistant(&api, "2", "other", "Other");
    let (status, text) = post(&address, Some(&other), &path, &stockholm()).await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    assert_eq!(text, "The streamer has not let you edit the settings.");
    let (_, added) = post(&address, Some(&session), &path, &stockholm()).await;
    let id = added["id"].as_str().unwrap();
    for rest in [format!("{path}/{id}"), format!("{path}/{id}/remove")] {
        assert_eq!(
            post(&address, Some(&other), &rest, &stockholm()).await.0,
            StatusCode::FORBIDDEN
        );
    }
    let published = json!({"places": [id], "public": true});
    let publish = format!("{path}/publish");
    assert_eq!(
        post(&address, None, &publish, &published).await.0,
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(
        post(&address, Some(&other), &publish, &published).await.0,
        StatusCode::FORBIDDEN
    );
    assert_eq!(
        own(&address, None, &page_id).await.0,
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(
        own(&address, Some(&other), &page_id).await.0,
        StatusCode::FORBIDDEN
    );
    assert_eq!(places(&address, &page_id).await, json!([]));
    api.accounts
        .set_assistant_permission(Platform::Twitch, "1", "2", Permission::EditSettings, true)
        .unwrap();
    assert_eq!(
        post(&address, Some(&other), &path, &stockholm()).await.0,
        StatusCode::OK
    );
    assert_eq!(
        post(&address, Some(&other), &publish, &published).await.0,
        StatusCode::OK
    );
    let (status, listed) = own(&address, Some(&other), &page_id).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(listed.as_array().unwrap().len(), 2);
    assert_eq!(
        places(&address, &page_id).await.as_array().unwrap().len(),
        1
    );
    assert_eq!(
        post(
            &address,
            Some(&other),
            &format!("{path}/{id}/remove"),
            &json!({})
        )
        .await
        .0,
        StatusCode::NO_CONTENT
    );
    assert_eq!(places(&address, &page_id).await, json!([]));
    let many: Vec<String> = (0..2001).map(|index| index.to_string()).collect();
    let (status, text) = post(
        &address,
        Some(&session),
        &publish,
        &json!({"places": many, "public": true}),
    )
    .await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(text, "At most 2000 places can be published at once.");
}

#[tokio::test]
async fn places_are_imported_together_or_not_at_all() {
    let (address, api) = start_api(None).await;
    let (session, _, page_id) = streamer(&api);
    create_account(&api, "2", "Other", "other");
    let other = api.auth.session("2", 0);
    let path = format!("{page_id}/places/import");
    let porto = json!({"latitude": 41.15, "longitude": -8.61, "name": "Day 1 - Porto", "tags": ["Portugal 2023"]});
    let body = json!({"places": [stockholm(), porto]});
    assert_eq!(
        post(&address, None, &path, &body).await.0,
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(
        post(&address, Some(&other), &path, &body).await.0,
        StatusCode::FORBIDDEN
    );
    let mut events = Events::open(
        &reqwest::Client::new(),
        &format!("http://{address}/pages/{page_id}/events"),
        &session,
    )
    .await;
    let (status, imported) = post(&address, Some(&session), &path, &body).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(events.next().await.0, "page");
    let imported = imported["places"].as_array().unwrap();
    assert_eq!(imported.len(), 2);
    assert_eq!(imported[0]["name"], "Stockholm");
    assert_eq!(imported[1]["tags"], json!(["portugal 2023"]));
    let mut unnamed = stockholm();
    unnamed["name"] = json!(" ");
    let (status, text) = post(
        &address,
        Some(&session),
        &path,
        &json!({"places": [stockholm(), stockholm(), unnamed]}),
    )
    .await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(
        text,
        "Place 3 can't be added. A place needs a name of at most 100 characters, its links must start with https://, its picture must be a link to an image and it takes at most 10 tags of at most 30 characters."
    );
    let many: Vec<Value> = (0..499).map(|_| stockholm()).collect();
    let (status, text) = post(&address, Some(&session), &path, &json!({ "places": many })).await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(text, "At most 500 places can be added.");
    api.places.show(&page_id);
    assert_eq!(
        places(&address, &page_id).await.as_array().unwrap().len(),
        2
    );
    api.accounts.set_premium("1", true).unwrap();
    for _ in 0..3 {
        let (status, _) = post(&address, Some(&session), &path, &json!({ "places": many })).await;
        assert_eq!(status, StatusCode::OK);
    }
    api.places.show(&page_id);
    assert_eq!(
        places(&address, &page_id).await.as_array().unwrap().len(),
        1499
    );
    let many: Vec<Value> = (0..502).map(|_| stockholm()).collect();
    let (status, text) = post(&address, Some(&session), &path, &json!({ "places": many })).await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(text, "At most 2000 places can be added.");
    api.accounts.set_premium("1", false).unwrap();
    let (status, text) = post(
        &address,
        Some(&session),
        &format!("{page_id}/places"),
        &stockholm(),
    )
    .await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(text, "At most 500 places can be added.");
    assert_eq!(
        places(&address, &page_id).await.as_array().unwrap().len(),
        1499
    );
}

#[tokio::test]
async fn imported_places_are_published_when_asked_for() {
    let (address, api) = start_api(None).await;
    let (session, _, page_id) = streamer(&api);
    let path = format!("{page_id}/places/import");
    let (status, imported) = post(
        &address,
        Some(&session),
        &path,
        &json!({"places": [stockholm()]}),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(imported["places"][0]["public"], false);
    assert_eq!(places(&address, &page_id).await, json!([]));
    let (status, imported) = post(
        &address,
        Some(&session),
        &path,
        &json!({"places": [stockholm(), stockholm()], "public": true}),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(imported["places"][0]["public"], true);
    assert_eq!(imported["places"][1]["public"], true);
    assert_eq!(
        places(&address, &page_id).await.as_array().unwrap().len(),
        2
    );
}

#[tokio::test]
async fn several_places_are_removed_together() {
    let (address, api) = start_api(None).await;
    let (session, _, page_id) = streamer(&api);
    create_account(&api, "2", "Other", "other");
    let other = api.auth.session("2", 0);
    let (_, imported) = post(
        &address,
        Some(&session),
        &format!("{page_id}/places/import"),
        &json!({"places": [stockholm(), stockholm(), stockholm()]}),
    )
    .await;
    let ids: Vec<Value> = imported["places"]
        .as_array()
        .unwrap()
        .iter()
        .map(|place| place["id"].clone())
        .collect();
    api.places.show(&page_id);
    let path = format!("{page_id}/places/remove");
    let body = json!({"places": [ids[0], ids[2], "gone"]});
    assert_eq!(
        post(&address, None, &path, &body).await.0,
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(
        post(&address, Some(&other), &path, &body).await.0,
        StatusCode::FORBIDDEN
    );
    let too_many: Vec<String> = (0..2001).map(|index| index.to_string()).collect();
    let (status, text) = post(
        &address,
        Some(&session),
        &path,
        &json!({ "places": too_many }),
    )
    .await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(text, "At most 2000 places can be removed at once.");
    let mut events = Events::open(
        &reqwest::Client::new(),
        &format!("http://{address}/pages/{page_id}/events"),
        &session,
    )
    .await;
    assert_eq!(
        post(&address, Some(&session), &path, &body).await.0,
        StatusCode::NO_CONTENT
    );
    assert_eq!(events.next().await.0, "page");
    let left = places(&address, &page_id).await;
    assert_eq!(left.as_array().unwrap().len(), 1);
    assert_eq!(left[0]["id"], ids[1]);
}

#[tokio::test]
async fn places_are_deleted_with_the_account() {
    let (address, api) = start_api(None).await;
    let (session, _, page_id) = streamer(&api);
    post(
        &address,
        Some(&session),
        &format!("{page_id}/places"),
        &stockholm(),
    )
    .await;
    api.places.show(&page_id);
    assert!(api.places.any(&page_id));
    let response = reqwest::Client::new()
        .post(format!("http://{address}/account/delete"))
        .bearer_auth(&session)
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::NO_CONTENT);
    assert!(!api.places.any(&page_id));
    let (_, world) = get_json(&address, "/places/tiles/0/0/0").await;
    assert_eq!(world["tags"], json!([]));
}

#[tokio::test]
async fn a_tiles_group_comes_with_its_streamers() {
    let (address, api) = start_api(None).await;
    let (session, _, page_id) = streamer(&api);
    let other = create_account(&api, "2", "Anna", "anna");
    post(
        &address,
        Some(&session),
        &format!("{page_id}/places"),
        &stockholm(),
    )
    .await;
    for name in ["Solna", "Sundbyberg"] {
        post(
            &address,
            Some(&api.auth.session("2", 0)),
            &format!("{}/places", other.page_id),
            &json!({"latitude": 59.36, "longitude": 18.0, "name": name}),
        )
        .await;
    }
    api.places.show(&page_id);
    api.places.show(&other.page_id);
    let (_, world) = get_json(&address, "/places/tiles/0/0/0").await;
    assert_eq!(world["places"][0]["count"], 3);
    let mut pages: Vec<&str> = world["places"][0]["pages"]
        .as_array()
        .unwrap()
        .iter()
        .map(|page| page.as_str().unwrap())
        .collect();
    pages.sort();
    let mut both = [other.page_id.as_str(), page_id.as_str()];
    both.sort();
    assert_eq!(pages, both);
    assert_eq!(world["streamers"][&other.page_id]["handle"], "anna");
    assert_eq!(world["streamers"][&page_id]["handle"], "erik");
}

#[tokio::test]
async fn every_streamers_places_are_in_the_tiles_and_the_latest_in_view() {
    let (address, api) = start_api(None).await;
    let (session, _, page_id) = streamer(&api);
    let other = create_account(&api, "2", "Anna", "anna");
    let (_, stockholm) = post(
        &address,
        Some(&session),
        &format!("{page_id}/places"),
        &stockholm(),
    )
    .await;
    let (_, sydney) = post(
        &address,
        Some(&api.auth.session("2", 0)),
        &format!("{}/places", other.page_id),
        &json!({"latitude": -33.87, "longitude": 151.21, "name": "Sydney"}),
    )
    .await;
    api.places.show(&page_id);
    api.places.show(&other.page_id);
    let response = post_as(
        &address,
        api.auth.session("2", 0),
        &format!("/account/pages/{}/settings", other.page_id),
        &json!({"accent": "pink"}),
    )
    .await;
    assert_eq!(response.status(), StatusCode::OK);
    let response = reqwest::get(format!("http://{address}/places/tiles/1/1/0"))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()["cache-control"], "public, max-age=600");
    let body = response.json::<Value>().await.unwrap();
    assert!(body["places"][0]["updatedAt"].is_u64());
    let streamers = json!({
        page_id.clone(): {
            "twitch": {"login": "erik", "name": "Erik", "avatar": null},
            "kick": null,
            "name": "erik",
            "avatar": null,
            "handle": "erik",
            "accent": "blue",
            "verified": false
        }
    });
    assert_eq!(
        body,
        json!({"places": [{
            "id": stockholm["id"],
            "page": page_id,
            "latitude": 59.33,
            "longitude": 18.07,
            "name": "Stockholm",
            "picture": "https://example.com/square.jpg",
            "updatedAt": body["places"][0]["updatedAt"]
        }], "tags": [
            {"tag": "midsummer", "count": 1},
            {"tag": "old town", "count": 1}
        ], "streamers": streamers})
    );
    let (status, body) = get_json(
        &address,
        "/places/latest?west=0&south=0&east=180&north=85.0511",
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        body,
        json!({"latest": [{
            "id": stockholm["id"],
            "page": page_id,
            "latitude": 59.33,
            "longitude": 18.07,
            "name": "Stockholm",
            "date": "2025-06-01",
            "endDate": "2025-06-03",
            "picture": "https://example.com/square.jpg",
            "updatedAt": body["latest"][0]["updatedAt"]
        }], "travelers": [{
            "page": page_id,
            "count": 1,
            "updatedAt": body["latest"][0]["updatedAt"],
            "date": "2025-06-01",
            "south": 59.33,
            "west": 18.07,
            "north": 59.33,
            "east": 18.07
        }], "countries": [], "streamers": streamers})
    );
    let (_, tile) = get_json(&address, "/places/tiles/1/1/1").await;
    assert_eq!(tile["places"][0]["id"], sydney["id"]);
    assert_eq!(tile["places"][0]["page"], other.page_id);
    post(
        &address,
        Some(&session),
        &format!("{page_id}/places"),
        &json!({"latitude": 59.36, "longitude": 18.0, "name": "Solna"}),
    )
    .await;
    api.places.show(&page_id);
    let (_, tile) = get_json(&address, "/places/tiles/3/4/2").await;
    let world = "/places/latest?west=-180&south=-85&east=180&north=85";
    let (_, latest) = get_json(&address, world).await;
    let updated = [0, 1].map(|index| latest["latest"][index]["updatedAt"].as_u64().unwrap());
    assert_eq!(
        tile["places"],
        json!([{
            "latitude": 59.345,
            "longitude": 18.035,
            "count": 2,
            "south": 59.33,
            "west": 18.0,
            "north": 59.36,
            "east": 18.07,
            "updatedAt": updated[0].max(updated[1]),
            "pages": [page_id]
        }])
    );
    assert_eq!(latest["latest"][1]["name"], "Solna");
    assert_eq!(tile["streamers"], streamers);
    for path in ["19/0/0", "1/2/0", "1/0/x", "1/0"] {
        let (status, _) = get_json(&address, &format!("/places/tiles/{path}")).await;
        assert!(status.is_client_error(), "{path}");
    }
    let (_, world) = get_json(&address, world).await;
    let names: Vec<&str> = world["latest"]
        .as_array()
        .unwrap()
        .iter()
        .map(|place| place["name"].as_str().unwrap())
        .collect();
    assert_eq!(names, ["Stockholm", "Solna", "Sydney"]);
    assert_eq!(world["latest"][0]["date"], "2025-06-01");
    assert_eq!(world["latest"][0]["endDate"], "2025-06-03");
    assert_eq!(world["latest"][0]["text"], Value::Null);
    assert_eq!(
        world["streamers"],
        json!({
            page_id.clone(): {
                "twitch": {"login": "erik", "name": "Erik", "avatar": null},
                "kick": null,
                "name": "erik",
                "avatar": null,
                "handle": "erik",
                "accent": "blue",
                "verified": false
            },
            other.page_id.clone(): {
                "twitch": {"login": "anna", "name": "Anna", "avatar": null},
                "kick": null,
                "name": "anna",
                "avatar": null,
                "handle": "anna",
                "accent": "pink",
                "verified": false
            }
        })
    );
    let (status, sweden) = get_json(
        &address,
        "/places/latest?west=17&south=59&east=19&north=60&tag=old%20town",
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let names: Vec<&str> = sweden["latest"]
        .as_array()
        .unwrap()
        .iter()
        .map(|place| place["name"].as_str().unwrap())
        .collect();
    assert_eq!(names, ["Stockholm"]);
    assert_eq!(sweden["travelers"][0]["page"], page_id);
    assert_eq!(sweden["travelers"][0]["count"], 1);
    assert_eq!(sweden["streamers"][&page_id]["name"], "erik");
    assert!(sweden["streamers"].get(&other.page_id).is_none());
    let (_, wrapped) = get_json(
        &address,
        "/places/latest?west=150&south=-40&east=-170&north=-30",
    )
    .await;
    assert_eq!(wrapped["latest"][0]["name"], "Sydney");
    for search in [
        "west=17&south=59&east=19",
        "west=17&south=60&east=19&north=59",
        "west=17&south=59&east=190&north=60",
        "west=x&south=59&east=19&north=60",
        "west=17&south=59&east=19&north=60&to=tomorrow",
    ] {
        let (status, _) = get_json(&address, &format!("/places/latest?{search}")).await;
        assert!(status.is_client_error(), "{search}");
    }
}

#[tokio::test]
async fn the_latest_places_in_view_can_be_the_most_recently_updated_first() {
    let (address, api) = start_api(None).await;
    let (session, _, page_id) = streamer(&api);
    let path = format!("{page_id}/places");
    for (name, date) in [("New", "2025-06-01"), ("Old", "2020-06-01")] {
        post(
            &address,
            Some(&session),
            &path,
            &json!({"latitude": 59.33, "longitude": 18.07, "name": name, "date": date}),
        )
        .await;
    }
    api.places.show(&page_id);
    let latest = |tile: &Value| -> Vec<String> {
        tile["latest"]
            .as_array()
            .unwrap()
            .iter()
            .map(|place| place["name"].as_str().unwrap().to_string())
            .collect()
    };
    let (_, by_date) = get_json(&address, "/places/tiles/0/0/0").await;
    assert_eq!(
        latest(
            &get_json(
                &address,
                "/places/latest?west=-180&south=-85&east=180&north=85"
            )
            .await
            .1
        ),
        ["New", "Old"]
    );
    let (status, by_updated) = get_json(&address, "/places/tiles/0/0/0?sort=updated").await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        latest(
            &get_json(
                &address,
                "/places/latest?west=-180&south=-85&east=180&north=85&sort=updated"
            )
            .await
            .1
        ),
        ["Old", "New"]
    );
    assert_eq!(by_updated["places"], by_date["places"]);
}

#[tokio::test]
async fn tiles_are_filtered_by_tag() {
    let (address, api) = start_api(None).await;
    let (session, _, page_id) = streamer(&api);
    let path = format!("{page_id}/places");
    let (_, stockholm) = post(&address, Some(&session), &path, &stockholm()).await;
    post(
        &address,
        Some(&session),
        &path,
        &json!({"latitude": 59.36, "longitude": 18.0, "name": "Solna", "tags": ["Midsummer"]}),
    )
    .await;
    post(
        &address,
        Some(&session),
        &path,
        &json!({"latitude": 59.4, "longitude": 18.1, "name": "Untagged"}),
    )
    .await;
    api.places.show(&page_id);
    let (_, world) = get_json(&address, "/places/tiles/0/0/0").await;
    assert_eq!(world["places"][0]["count"], 3);
    assert_eq!(
        world["tags"],
        json!([{"tag": "midsummer", "count": 2}, {"tag": "old town", "count": 1}])
    );
    let response = reqwest::get(format!(
        "http://{address}/places/tiles/0/0/0?tag=Old%20Town"
    ))
    .await
    .unwrap();
    assert_eq!(response.headers()["cache-control"], "public, max-age=600");
    let tile: Value = response.json().await.unwrap();
    assert_eq!(tile["places"][0]["id"], stockholm["id"]);
    assert_eq!(tile["places"].as_array().unwrap().len(), 1);
    let (_, latest) = get_json(
        &address,
        "/places/latest?west=-180&south=-85&east=180&north=85&tag=Old%20Town",
    )
    .await;
    assert_eq!(latest["latest"].as_array().unwrap().len(), 1);
    assert_eq!(tile["tags"], world["tags"]);
    assert_eq!(tile["streamers"].as_object().unwrap().len(), 1);
    let (_, tile) = get_json(&address, "/places/tiles/0/0/0?tag=midsummer").await;
    assert_eq!(tile["places"][0]["count"], 2);
    let response = reqwest::get(format!("http://{address}/places/tags?prefix=%23MID"))
        .await
        .unwrap();
    assert_eq!(response.headers()["cache-control"], "public, max-age=600");
    assert_eq!(
        response.json::<Value>().await.unwrap(),
        json!({"tags": [{"tag": "midsummer", "count": 2}]})
    );
    let (_, found) = get_json(&address, "/places/tags").await;
    assert_eq!(found["tags"], world["tags"]);
    let (_, found) = get_json(&address, "/places/tags?prefix=town").await;
    assert_eq!(found["tags"], json!([]));
    let (_, tile) = get_json(
        &address,
        "/places/tiles/0/0/0?tag=midsummer&tag=Old%20Town&other=1",
    )
    .await;
    assert_eq!(tile["places"][0]["id"], stockholm["id"]);
    assert_eq!(tile["places"].as_array().unwrap().len(), 1);
    let (_, tile) = get_json(&address, "/places/tiles/0/0/0?tag=midsummer&tag=trains").await;
    assert_eq!(tile["places"], json!([]));
    let (status, tile) = get_json(&address, "/places/tiles/0/0/0?tag=trains").await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(tile["places"], json!([]));
    assert_eq!(tile["streamers"], json!({}));
    for tags in [
        json!(["x".repeat(31)]),
        json!(vec!["a"; 0]),
        json!((0..11).map(|index| index.to_string()).collect::<Vec<_>>()),
    ] {
        let (status, _) = post(
            &address,
            Some(&session),
            &path,
            &json!({"latitude": 0, "longitude": 0, "name": "Null Island", "tags": tags}),
        )
        .await;
        assert_eq!(
            status,
            if tags.as_array().unwrap().is_empty() {
                StatusCode::OK
            } else {
                StatusCode::UNPROCESSABLE_ENTITY
            }
        );
    }
}

#[tokio::test]
async fn the_countries_with_places_matching_the_filters_are_listed() {
    let (address, api) = start_api(None).await;
    let (session, _, page_id) = streamer(&api);
    let path = format!("{page_id}/places");
    post(
        &address,
        Some(&session),
        &path,
        &json!({"latitude": 59.33, "longitude": 18.07, "name": "Stockholm", "tags": ["Sweden", "food"]}),
    )
    .await;
    post(
        &address,
        Some(&session),
        &path,
        &json!({"latitude": 59.91, "longitude": 10.75, "name": "Oslo", "tags": ["Norway"], "date": "2099-01-01"}),
    )
    .await;
    api.places.show(&page_id);
    let response = reqwest::get(format!("http://{address}/places/countries"))
        .await
        .unwrap();
    assert_eq!(response.headers()["cache-control"], "public, max-age=600");
    let mut countries: Vec<String> = response.json().await.unwrap();
    countries.sort();
    assert_eq!(countries, ["norway", "sweden"]);
    let (_, food) = get_json(&address, "/places/countries?tag=food").await;
    assert_eq!(food, json!(["sweden"]));
    let (_, visited) = get_json(&address, "/places/countries?to=2026-12-19").await;
    assert_eq!(visited, json!(["sweden"]));
    let (_, verified) = get_json(&address, "/places/countries?verified=true").await;
    assert_eq!(verified, json!([]));
    let (status, _) = get_json(&address, "/places/countries?to=tomorrow").await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn the_places_are_counted_per_month() {
    let (address, api) = start_api(None).await;
    let (session, _, page_id) = streamer(&api);
    let path = format!("{page_id}/places");
    post(
        &address,
        Some(&session),
        &path,
        &json!({"latitude": 59.91, "longitude": 10.75, "name": "Oslo", "tags": ["Norway"], "date": "2026-01-30", "endDate": "2026-02-02"}),
    )
    .await;
    api.places.show(&page_id);
    let response = reqwest::get(format!("http://{address}/places/months"))
        .await
        .unwrap();
    assert_eq!(response.headers()["cache-control"], "public, max-age=600");
    let months: Value = response.json().await.unwrap();
    assert_eq!(months, json!([["2026-01", "2026-02", 1]]));
    let (_, others) = get_json(&address, "/places/months?tag=sweden").await;
    assert_eq!(others, json!([]));
}

#[tokio::test]
async fn tiles_are_filtered_by_days() {
    let (address, api) = start_api(None).await;
    let (session, _, page_id) = streamer(&api);
    let path = format!("{page_id}/places");
    post(&address, Some(&session), &path, &stockholm()).await;
    post(
        &address,
        Some(&session),
        &path,
        &json!({"latitude": 59.36, "longitude": 18.0, "name": "Solna", "date": "2031-02-01", "tags": ["planned"]}),
    )
    .await;
    post(
        &address,
        Some(&session),
        &path,
        &json!({"latitude": 59.4, "longitude": 18.1, "name": "Undated"}),
    )
    .await;
    api.places.show(&page_id);
    let names = |tile: &Value| -> Vec<String> {
        tile["latest"]
            .as_array()
            .unwrap()
            .iter()
            .map(|place| place["name"].as_str().unwrap().to_string())
            .collect()
    };
    assert_eq!(
        names(
            &get_json(
                &address,
                "/places/latest?west=-180&south=-85&east=180&north=85"
            )
            .await
            .1
        ),
        ["Solna", "Stockholm", "Undated"]
    );
    let (_, tile) = get_json(&address, "/places/tiles/0/0/0?to=2026-12-10").await;
    assert_eq!(
        names(
            &get_json(
                &address,
                "/places/latest?west=-180&south=-85&east=180&north=85&to=2026-12-10"
            )
            .await
            .1
        ),
        ["Stockholm", "Undated"]
    );
    assert_eq!(tile["places"][0]["count"], 2);
    assert_eq!(
        tile["tags"],
        json!([{"tag": "midsummer", "count": 1}, {"tag": "old town", "count": 1}])
    );
    assert_eq!(
        names(
            &get_json(
                &address,
                "/places/latest?west=-180&south=-85&east=180&north=85&after=2025-06-01"
            )
            .await
            .1
        ),
        ["Solna"]
    );
    assert_eq!(
        names(
            &get_json(
                &address,
                "/places/latest?west=-180&south=-85&east=180&north=85&after=2025-05-31"
            )
            .await
            .1
        ),
        ["Stockholm", "Solna"]
    );
    assert_eq!(
        names(
            &get_json(
                &address,
                "/places/latest?west=-180&south=-85&east=180&north=85&from=2025-06-03"
            )
            .await
            .1
        ),
        ["Solna", "Stockholm"]
    );
    let (_, tile) = get_json(&address, "/places/tiles/0/0/0?from=2026-12-11").await;
    assert_eq!(
        names(
            &get_json(
                &address,
                "/places/latest?west=-180&south=-85&east=180&north=85&from=2026-12-11"
            )
            .await
            .1
        ),
        ["Solna"]
    );
    assert_eq!(tile["places"][0]["name"], "Solna");
    assert_eq!(tile["tags"], json!([{"tag": "planned", "count": 1}]));
    assert_eq!(names(&get_json(&address, "/places/latest?west=-180&south=-85&east=180&north=85&from=2025-06-03&to=2025-06-30&tag=midsummer").await.1), ["Stockholm"]);
    assert!(
        names(
            &get_json(
                &address,
                "/places/latest?west=-180&south=-85&east=180&north=85&from=2025-06-04&to=2025-06-30"
            )
            .await
            .1
        )
        .is_empty()
    );
    for days in [
        "to=tomorrow",
        "from=2025-02-30",
        "from=",
        "to=2025-6-1",
        "after=soon",
    ] {
        let (status, _) = get_json(&address, &format!("/places/tiles/0/0/0?{days}")).await;
        assert_eq!(status, StatusCode::NOT_FOUND, "{days}");
    }
}

#[tokio::test]
async fn streamers_with_places_are_found_by_how_their_name_or_login_starts() {
    let (address, api) = start_api(None).await;
    let (session, _, page_id) = streamer(&api);
    let other = create_account(&api, "2", "Erika", "erika");
    let other_session = api.auth.session("2", 0);
    api.accounts
        .set_names("1", "wanderer", Some("Erik the Wanderer"))
        .unwrap();
    let found = async |prefix: &str| {
        get_json(&address, &format!("/places/streamers?prefix={prefix}"))
            .await
            .1
    };
    assert_eq!(found("er").await, json!({"streamers": []}));
    let (_, place) = post(
        &address,
        Some(&session),
        &format!("{page_id}/places"),
        &stockholm(),
    )
    .await;
    api.places.show(&page_id);
    let response = reqwest::get(format!("http://{address}/places/streamers?prefix=%20ER"))
        .await
        .unwrap();
    assert_eq!(response.headers()["cache-control"], "public, max-age=600");
    let expected = json!({"streamers": [{
        "page": page_id,
        "handle": "wanderer",
        "name": "Erik the Wanderer",
        "avatar": null,
        "twitch": {"login": "erik", "name": "Erik", "avatar": null},
        "kick": null,
        "accent": "blue",
        "verified": false
    }]});
    assert_eq!(response.json::<Value>().await.unwrap(), expected);
    assert_eq!(found("Wand").await, expected);
    assert_eq!(found("erik").await, expected);
    assert_eq!(found("erika").await, json!({"streamers": []}));
    assert_eq!(found("rik").await, json!({"streamers": []}));
    assert_eq!(found("ERIK%20the%20w").await, expected);
    assert_eq!(found("the%20w").await, json!({"streamers": []}));
    api.accounts.set_premium("1", true).unwrap();
    assert_eq!(found("erik%20the%20w").await, expected);
    api.accounts
        .set_names("2", "erika", Some("Åsa Эрик"))
        .unwrap();
    let (_, named) = post(
        &address,
        Some(&other_session),
        &format!("{}/places", other.page_id),
        &stockholm(),
    )
    .await;
    api.places.show(&other.page_id);
    assert_eq!(
        found("%C3%A5sa%20%D1%8D").await["streamers"][0]["name"],
        "Åsa Эрик"
    );
    api.accounts.set_names("2", "erika", None).unwrap();
    assert_eq!(found("%C3%A5sa").await, json!({"streamers": []}));
    post(
        &address,
        Some(&other_session),
        &format!(
            "{}/places/{}/remove",
            other.page_id,
            named["id"].as_str().unwrap()
        ),
        &json!({}),
    )
    .await;
    assert_eq!(found("").await, json!({"streamers": []}));
    let (status, _) = get_json(&address, "/places/streamers").await;
    assert_eq!(status, StatusCode::OK);
    post(
        &address,
        Some(&session),
        &format!("{page_id}/places/{}/remove", place["id"].as_str().unwrap()),
        &json!({}),
    )
    .await;
    assert_eq!(found("er").await, json!({"streamers": []}));
}

#[tokio::test]
async fn linked_kick_clips_get_their_thumbnail_looked_up_once() {
    let (kick, fake) = start_kick().await;
    let (address, api) = start_api_with(None, None, None, Some(kick_app(&kick)), None).await;
    let (session, _, page_id) = streamer(&api);
    let place = |links: Value| {
        json!({
            "latitude": 59.33,
            "longitude": 18.07,
            "name": "Stockholm",
            "links": links
        })
    };
    let (status, added) = post(
        &address,
        Some(&session),
        &format!("{page_id}/places"),
        &place(json!([
            {
                "url": "https://kick.com/erik/clips/clip_01A",
                "description": "Fika",
                "thumbnail": "https://clips.kick.com/clips/1d/clip_OTHER/thumbnail.webp"
            },
            {"url": "https://kick.com/erik/clips/clip_MISSING"},
            {"url": "https://kick.com/erik/clips/clip_LOGO"},
            {
                "url": "https://example.com/harbour.jpg",
                "thumbnail": "https://clips.kick.com/clips/1d/clip_01A/thumbnail.webp"
            }
        ])),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        added["links"],
        json!([
            {
                "url": "https://kick.com/erik/clips/clip_01A",
                "description": "Fika",
                "thumbnail": "https://clips.kick.com/clips/1d/clip_01A/thumbnail.webp"
            },
            {"url": "https://kick.com/erik/clips/clip_MISSING"},
            {"url": "https://kick.com/erik/clips/clip_LOGO"},
            {"url": "https://example.com/harbour.jpg"}
        ])
    );
    assert_eq!(
        *fake.clips.lock().unwrap(),
        ["erik/clip_01A", "erik/clip_MISSING", "erik/clip_LOGO"]
    );
    let id = added["id"].as_str().unwrap();
    let (status, updated) = post(
        &address,
        Some(&session),
        &format!("{page_id}/places/{id}"),
        &place(json!([
            {"url": "https://kick.com/erik/clips/clip_01A"},
            {"url": "https://kick.com/erik?clip=clip_01B"},
            {"url": "https://kick.com/erik/clips/clip_DOWN"},
            {"url": "https://kick.com/erik/clips/clip_01C"}
        ])),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let links = json!([
        {
            "url": "https://kick.com/erik/clips/clip_01A",
            "thumbnail": "https://clips.kick.com/clips/1d/clip_01A/thumbnail.webp"
        },
        {
            "url": "https://kick.com/erik?clip=clip_01B",
            "thumbnail": "https://clips.kick.com/clips/1d/clip_01B/thumbnail.webp"
        },
        {"url": "https://kick.com/erik/clips/clip_DOWN"},
        {"url": "https://kick.com/erik/clips/clip_01C"}
    ]);
    assert_eq!(updated["links"], links);
    assert_eq!(
        own(&address, Some(&session), &page_id).await.1[0]["links"],
        links
    );
    assert_eq!(
        *fake.clips.lock().unwrap(),
        [
            "erik/clip_01A",
            "erik/clip_MISSING",
            "erik/clip_LOGO",
            "erik/clip_01B",
            "erik/clip_DOWN"
        ]
    );
}

async fn kick_thumbnail(
    address: &str,
    session: Option<&str>,
    page_id: &str,
    link: &str,
) -> (StatusCode, Value) {
    let mut request = reqwest::Client::new()
        .get(format!(
            "http://{address}/account/pages/{page_id}/places/kick-thumbnail"
        ))
        .query(&[("link", link)]);
    if let Some(session) = session {
        request = request.bearer_auth(session);
    }
    let response = request.send().await.unwrap();
    let status = response.status();
    (status, response.json().await.unwrap_or_default())
}

#[tokio::test]
async fn the_editor_gets_a_kick_clips_thumbnail_before_saving_and_the_save_takes_it() {
    let (kick, fake) = start_kick().await;
    let (address, api) = start_api_with(None, None, None, Some(kick_app(&kick)), None).await;
    let (session, _, page_id) = streamer(&api);
    create_account(&api, "2", "Other", "other");
    let other = api.auth.session("2", 0);
    let clip = "https://kick.com/erik/clips/clip_01A";
    assert_eq!(
        kick_thumbnail(&address, None, &page_id, clip).await.0,
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(
        kick_thumbnail(&address, Some(&other), &page_id, clip)
            .await
            .0,
        StatusCode::FORBIDDEN
    );
    let found = json!({"thumbnail": "https://clips.kick.com/clips/1d/clip_01A/thumbnail.webp"});
    for _ in 0..2 {
        assert_eq!(
            kick_thumbnail(&address, Some(&session), &page_id, clip).await,
            (StatusCode::OK, found.clone())
        );
    }
    for link in [
        "https://kick.com/erik/clips/clip_MISSING",
        "https://kick.com/erik/clips/clip_DOWN",
        "https://example.com/harbour.jpg",
    ] {
        assert_eq!(
            kick_thumbnail(&address, Some(&session), &page_id, link).await,
            (StatusCode::OK, json!({"thumbnail": null}))
        );
    }
    let (status, added) = post(
        &address,
        Some(&session),
        &format!("{page_id}/places"),
        &json!({
            "latitude": 59.33,
            "longitude": 18.07,
            "name": "Stockholm",
            "links": [{"url": clip}, {"url": "https://kick.com/erik/clips/clip_MISSING"}]
        }),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        added["links"],
        json!([
            {
                "url": "https://kick.com/erik/clips/clip_01A",
                "thumbnail": "https://clips.kick.com/clips/1d/clip_01A/thumbnail.webp"
            },
            {"url": "https://kick.com/erik/clips/clip_MISSING"}
        ])
    );
    assert_eq!(
        *fake.clips.lock().unwrap(),
        [
            "erik/clip_01A",
            "erik/clip_MISSING",
            "erik/clip_DOWN",
            "erik/clip_MISSING"
        ]
    );
}

#[tokio::test]
async fn a_page_gets_ten_kick_clip_thumbnails_a_minute() {
    let (kick, fake) = start_kick().await;
    let (address, api) = start_api_with(None, None, None, Some(kick_app(&kick)), None).await;
    let (session, _, page_id) = streamer(&api);
    let mut found = Vec::new();
    for number in 0..11 {
        let link = format!("https://kick.com/erik/clips/clip_{number}");
        let (status, answer) = kick_thumbnail(&address, Some(&session), &page_id, &link).await;
        assert_eq!(status, StatusCode::OK);
        found.push(answer["thumbnail"].is_string());
    }
    assert_eq!(
        found,
        [
            true, true, true, true, true, true, true, true, true, true, false
        ]
    );
    assert_eq!(fake.clips.lock().unwrap().len(), 10);
}

#[tokio::test]
async fn kick_clips_are_linked_without_a_thumbnail_without_kick() {
    let (address, api) = start_api(None).await;
    let (session, _, page_id) = streamer(&api);
    let (status, added) = post(
        &address,
        Some(&session),
        &format!("{page_id}/places"),
        &json!({
            "latitude": 59.33,
            "longitude": 18.07,
            "name": "Stockholm",
            "links": [{"url": "https://kick.com/erik/clips/clip_01A"}]
        }),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        added["links"],
        json!([{"url": "https://kick.com/erik/clips/clip_01A"}])
    );
}

#[tokio::test]
async fn stored_kick_clips_without_a_thumbnail_are_looked_up() {
    let (kick, fake) = start_kick().await;
    let (address, api) = start_api_with(None, None, None, Some(kick_app(&kick)), None).await;
    let (session, _, page_id) = streamer(&api);
    let add = |name: &str, links: Value| {
        let place = json!({"latitude": 59.33, "longitude": 18.07, "name": name, "links": links});
        api.places
            .add(&page_id, serde_json::from_value(place).unwrap())
            .unwrap()
            .id
    };
    add(
        "Stockholm",
        json!([
            {"url": "https://kick.com/erik/clips/clip_01A", "description": "Fika"},
            {"url": "https://example.com/kick.com.jpg"},
            {"url": "https://kick.com/erik/clips/clip_MISSING"},
            {"url": "https://kick.com/erik/clips/clip_01A"}
        ]),
    );
    let down = add(
        "Uppsala",
        json!([
            {"url": "https://kick.com/erik/clips/clip_DOWN"},
            {"url": "https://kick.com/erik?clip=clip_01B"}
        ]),
    );
    let links = async || {
        let (_, places) = own(&address, Some(&session), &page_id).await;
        let mut links: Vec<(String, Value)> = places
            .as_array()
            .unwrap()
            .iter()
            .map(|place| {
                (
                    place["name"].as_str().unwrap().to_string(),
                    place["links"].clone(),
                )
            })
            .collect();
        links.sort_by(|a, b| a.0.cmp(&b.0));
        links
    };
    let looked_up = || std::mem::take(&mut *fake.clips.lock().unwrap());
    crate::api::add_kick_thumbnails(api.clone(), std::time::Duration::ZERO).await;
    let stockholm = json!([
        {
            "url": "https://kick.com/erik/clips/clip_01A",
            "description": "Fika",
            "thumbnail": "https://clips.kick.com/clips/1d/clip_01A/thumbnail.webp"
        },
        {"url": "https://example.com/kick.com.jpg"},
        {"url": "https://kick.com/erik/clips/clip_MISSING"},
        {
            "url": "https://kick.com/erik/clips/clip_01A",
            "thumbnail": "https://clips.kick.com/clips/1d/clip_01A/thumbnail.webp"
        }
    ]);
    assert_eq!(
        links().await,
        [
            ("Stockholm".to_string(), stockholm.clone()),
            (
                "Uppsala".to_string(),
                json!([
                    {"url": "https://kick.com/erik/clips/clip_DOWN"},
                    {"url": "https://kick.com/erik?clip=clip_01B"}
                ])
            )
        ]
    );
    assert_eq!(
        looked_up(),
        ["erik/clip_01A", "erik/clip_MISSING", "erik/clip_DOWN"]
    );
    api.places.remove(&page_id, &down).unwrap();
    add(
        "Uppsala",
        json!([{"url": "https://kick.com/erik?clip=clip_01B"}]),
    );
    crate::api::add_kick_thumbnails(api.clone(), std::time::Duration::ZERO).await;
    let uppsala = json!([{
        "url": "https://kick.com/erik?clip=clip_01B",
        "thumbnail": "https://clips.kick.com/clips/1d/clip_01B/thumbnail.webp"
    }]);
    assert_eq!(
        links().await,
        [
            ("Stockholm".to_string(), stockholm.clone()),
            ("Uppsala".to_string(), uppsala.clone())
        ]
    );
    assert_eq!(looked_up(), ["erik/clip_MISSING", "erik/clip_01B"]);
    add(
        "Västerås",
        json!([{"url": "https://kick.com/erik/clips/clip_01C"}]),
    );
    crate::api::add_kick_thumbnails(api.clone(), std::time::Duration::ZERO).await;
    assert_eq!(
        links().await,
        [
            ("Stockholm".to_string(), stockholm),
            ("Uppsala".to_string(), uppsala),
            (
                "Västerås".to_string(),
                json!([{
                    "url": "https://kick.com/erik/clips/clip_01C",
                    "thumbnail": "https://clips.kick.com/clips/1d/clip_01C/thumbnail.webp"
                }])
            )
        ]
    );
    assert_eq!(looked_up(), ["erik/clip_MISSING", "erik/clip_01C"]);
}

#[tokio::test]
async fn stored_kick_clips_are_left_alone_without_kick() {
    let (address, api) = start_api(None).await;
    let (session, _, page_id) = streamer(&api);
    let place = json!({
        "latitude": 59.33,
        "longitude": 18.07,
        "name": "Stockholm",
        "links": [{"url": "https://kick.com/erik/clips/clip_01A"}]
    });
    api.places
        .add(&page_id, serde_json::from_value(place).unwrap())
        .unwrap();
    crate::api::add_kick_thumbnails(api.clone(), std::time::Duration::ZERO).await;
    assert_eq!(
        own(&address, Some(&session), &page_id).await.1[0]["links"],
        json!([{"url": "https://kick.com/erik/clips/clip_01A"}])
    );
}

#[tokio::test]
async fn undated_places_are_not_published() {
    let (address, api) = start_api(None).await;
    let (session, _, page_id) = streamer(&api);
    let undated = json!({"latitude": 59.91, "longitude": 10.75, "name": "Oslo"});
    let mut ids = Vec::new();
    for place in [&undated, &undated, &stockholm()] {
        let (_, added) = post(
            &address,
            Some(&session),
            &format!("{page_id}/places"),
            place,
        )
        .await;
        ids.push(added["id"].clone());
    }
    let publish = format!("{page_id}/places/publish");
    for (chosen, message) in [
        (&ids[..1], "Add a date to publish this place."),
        (&ids[..2], "Add a date to these places to publish them."),
    ] {
        let (status, text) = post(
            &address,
            Some(&session),
            &publish,
            &json!({"places": chosen, "public": true}),
        )
        .await;
        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
        assert_eq!(text, message);
    }
    assert_eq!(places(&address, &page_id).await, json!([]));
    let (status, answer) = post(
        &address,
        Some(&session),
        &publish,
        &json!({"places": ids, "public": true}),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(answer, json!({"undated": 2}));
    let listed = places(&address, &page_id).await;
    assert_eq!(listed.as_array().unwrap().len(), 1);
    assert_eq!(listed[0]["name"], "Stockholm");
}

#[tokio::test]
async fn places_from_before_automatic_pictures_get_their_clips_pictures_once() {
    let (address, api) = start_clips().await;
    let (session, _, page_id) = streamer(&api);
    let clip = "https://static-cdn.jtvnw.net/clip.jpg";
    let video = "https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg";
    let own_picture = "https://example.com/own.jpg";
    let add = |name: &str, picture: Value, links: Value, spots: Value| {
        let place = json!({
            "latitude": 59.33,
            "longitude": 18.07,
            "name": name,
            "picture": picture,
            "links": links,
            "spots": spots
        });
        api.places
            .add(&page_id, serde_json::from_value(place).unwrap())
            .unwrap()
            .id
    };
    let twitch = |slug: &str| json!({"url": format!("https://clips.twitch.tv/{slug}")});
    let spot = json!({"latitude": 59.33, "longitude": 18.07});
    add("Clip", Value::Null, json!([twitch("Abc")]), json!([]));
    add("Gone", Value::Null, json!([twitch("Missing")]), json!([]));
    add(
        "Own",
        json!(own_picture),
        json!([{"url": "https://clips.twitch.tv/Abc", "spot": 0}]),
        json!([spot]),
    );
    add(
        "Spot",
        Value::Null,
        json!([
            {"url": "https://clips.twitch.tv/Abc", "spot": 0},
            {"url": "https://youtu.be/dQw4w9WgXcQ"}
        ]),
        json!([spot, spot]),
    );
    let down = add("Down", Value::Null, json!([twitch("Broken")]), json!([]));
    let last = add("Last", Value::Null, json!([twitch("Abc")]), json!([]));
    add("New", Value::Null, json!([twitch("Abc")]), json!([]));
    api.database
        .lock()
        .execute(
            "INSERT INTO unpictured_places SELECT id FROM places WHERE name != 'New'",
            [],
        )
        .unwrap();
    let pictures = async || {
        let (_, places) = own(&address, Some(&session), &page_id).await;
        let mut pictures: Vec<(String, Value, Vec<Value>)> = places
            .as_array()
            .unwrap()
            .iter()
            .map(|place| {
                (
                    place["name"].as_str().unwrap().to_string(),
                    place["picture"].clone(),
                    place["spots"]
                        .as_array()
                        .into_iter()
                        .flatten()
                        .map(|spot| spot["picture"].clone())
                        .collect(),
                )
            })
            .collect();
        pictures.sort_by(|a, b| a.0.cmp(&b.0));
        pictures
    };
    let expected = |last: Value| {
        [
            ("Clip".to_string(), json!(clip), vec![]),
            ("Down".to_string(), Value::Null, vec![]),
            ("Gone".to_string(), Value::Null, vec![]),
            ("Last".to_string(), last, vec![]),
            ("New".to_string(), Value::Null, vec![]),
            ("Own".to_string(), json!(own_picture), vec![json!(clip)]),
            (
                "Spot".to_string(),
                json!(video),
                vec![json!(clip), Value::Null],
            ),
        ]
    };
    crate::api::add_pictures(api.clone(), std::time::Duration::ZERO).await;
    assert_eq!(pictures().await, expected(Value::Null));
    let queued: Vec<String> = api
        .places
        .unpictured()
        .into_iter()
        .map(|(place, _)| place)
        .collect();
    assert_eq!(queued, [down.clone(), last.clone()]);
    let saved = json!({
        "latitude": 59.33,
        "longitude": 18.07,
        "name": "Down",
        "links": [twitch("Broken")]
    });
    api.places
        .update(&page_id, &down, serde_json::from_value(saved).unwrap())
        .unwrap();
    crate::api::add_pictures(api.clone(), std::time::Duration::ZERO).await;
    assert_eq!(pictures().await, expected(json!(clip)));
    assert!(api.places.unpictured().is_empty());
}
