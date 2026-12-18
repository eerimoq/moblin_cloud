use std::collections::HashMap;

use axum::extract::Query;
use axum::http::header::AUTHORIZATION;
use axum::http::{HeaderMap, StatusCode};
use axum::response::IntoResponse;
use axum::routing::{get, post};
use axum::{Json, Router};
use serde_json::json;

use super::serve_local;
use crate::auth::OAuthApp;

pub(crate) async fn start_twitch() -> String {
    let router = Router::new()
        .route(
            "/token",
            post(|body: String| async move {
                if body.contains("grant_type=client_credentials") {
                    assert!(body.contains("client_id=id&client_secret=secret"));
                    return Json(json!({"access_token": "app", "token_type": "bearer"}));
                }
                assert!(body.contains("code=c"));
                Json(json!({"access_token": "u", "token_type": "bearer"}))
            }),
        )
        .route(
            "/users",
            get(
                |headers: HeaderMap, Query(query): Query<HashMap<String, String>>| async move {
                    assert_eq!(headers["client-id"], "id");
                    let Some(login) = query.get("login") else {
                        assert_eq!(headers[AUTHORIZATION], "Bearer u");
                        return Json(json!({"data": [{
                            "id": "42",
                            "login": "erik",
                            "display_name": "Erik",
                            "profile_image_url": "https://static-cdn.jtvnw.net/erik.png",
                        }]}))
                        .into_response();
                    };
                    assert_eq!(headers[AUTHORIZATION], "Bearer app");
                    let user = match login.as_str() {
                        "nobody" => return Json(json!({"data": []})).into_response(),
                        "broken" => return StatusCode::INTERNAL_SERVER_ERROR.into_response(),
                        "bob" => json!({"id": "9", "login": "Bob", "display_name": "Bob"}),
                        "erik" => json!({"id": "1", "login": "erik", "display_name": "Erik"}),
                        "mod21" => {
                            json!({"id": "21", "login": "mod21", "display_name": "Mod 21"})
                        }
                        login => json!({"id": login, "login": login, "display_name": ""}),
                    };
                    let limit = [
                        ("ratelimit-limit", "800"),
                        ("ratelimit-remaining", "795"),
                        ("ratelimit-reset", "4102444800"),
                    ];
                    (limit, Json(json!({"data": [user]}))).into_response()
                },
            ),
        )
        .route(
            "/clips",
            get(
                |headers: HeaderMap, Query(query): Query<HashMap<String, String>>| async move {
                    assert_eq!(headers["client-id"], "id");
                    assert_eq!(headers[AUTHORIZATION], "Bearer app");
                    if let Some(broadcaster) = query.get("broadcaster_id") {
                        assert_eq!(query["first"], "100");
                        if broadcaster == "3" {
                            return StatusCode::INTERNAL_SERVER_ERROR.into_response();
                        }
                        assert_eq!(broadcaster, "1");
                        let started = &query["started_at"];
                        let featured =
                            query.get("is_featured").is_some_and(|featured| featured == "true");
                        if started == "2025-05-31T12:00:00Z" {
                            if query["ended_at"] == "2025-06-04T12:00:00Z" {
                                if featured {
                                    return Json(json!({"data": []})).into_response();
                                }
                                return Json(json!({"data": [{
                                    "id": "Later-3",
                                    "title": "Later",
                                    "thumbnail_url": "https://static-cdn.jtvnw.net/later.jpg",
                                    "created_at": "2025-06-03T10:00:00Z",
                                    "view_count": 3,
                                }]}))
                                .into_response();
                            }
                            assert_eq!(query["ended_at"], "2025-06-02T12:00:00Z");
                            if featured {
                                return Json(json!({"data": [{
                                    "id": "Starred-5",
                                    "title": "Starred",
                                    "thumbnail_url": "https://static-cdn.jtvnw.net/starred.jpg",
                                    "created_at": "2025-06-01T09:00:00Z",
                                    "view_count": 1,
                                    "is_featured": true,
                                }]}))
                                .into_response();
                            }
                            return Json(json!({"data": [
                                {
                                    "id": "Harbour_2",
                                    "title": "",
                                    "thumbnail_url": "",
                                    "created_at": "2025-06-01T11:00:00Z",
                                    "view_count": 10,
                                },
                                {
                                    "id": "Sunset-1",
                                    "title": "Sunset",
                                    "thumbnail_url": "https://static-cdn.jtvnw.net/sunset.jpg",
                                    "created_at": "2025-06-01T10:00:00Z",
                                    "view_count": 30,
                                },
                                {
                                    "id": "not a slug",
                                    "title": "Skipped",
                                    "thumbnail_url": "https://static-cdn.jtvnw.net/clip.jpg",
                                    "created_at": "2025-06-01T12:00:00Z",
                                    "view_count": 100,
                                },
                                {
                                    "id": "Starred-5",
                                    "title": "Starred",
                                    "thumbnail_url": "https://static-cdn.jtvnw.net/starred.jpg",
                                    "created_at": "2025-06-01T09:00:00Z",
                                    "view_count": 1,
                                },
                            ]}))
                            .into_response();
                        }
                        if featured {
                            return Json(json!({"data": [{
                                "id": "Starred-4",
                                "title": "Starred",
                                "thumbnail_url": "https://static-cdn.jtvnw.net/starred.jpg",
                                "created_at": started,
                                "view_count": 1,
                                "is_featured": true,
                            }]}))
                            .into_response();
                        }
                        return Json(json!({"data": [
                            {
                                "id": "Quiet-1",
                                "title": "Quiet",
                                "thumbnail_url": "https://static-cdn.jtvnw.net/quiet.jpg",
                                "created_at": started,
                                "view_count": 5,
                            },
                            {
                                "id": "Popular-2",
                                "title": "Popular",
                                "thumbnail_url": "https://static-cdn.jtvnw.net/popular.jpg",
                                "created_at": started,
                                "view_count": 50,
                            },
                            {
                                "id": "Undated-3",
                                "title": "Undated",
                                "view_count": 500,
                            },
                        ]}))
                        .into_response();
                    }
                    let clip = |duration: f64| {
                        json!({
                            "id": query["id"],
                            "title": format!(" Clip {} ", query["id"]),
                            "duration": duration,
                            "thumbnail_url": "https://static-cdn.jtvnw.net/clip.jpg",
                        })
                    };
                    match query["id"].as_str() {
                        "Missing" => Json(json!({"data": []})).into_response(),
                        "Broken" => StatusCode::INTERNAL_SERVER_ERROR.into_response(),
                        "Long" => Json(json!({"data": [clip(60.0)]})).into_response(),
                        _ => Json(json!({"data": [clip(28.3)]})).into_response(),
                    }
                },
            ),
        )
        .route(
            "/streams",
            get(
                |headers: HeaderMap, Query(query): Query<Vec<(String, String)>>| async move {
                    assert_eq!(headers["client-id"], "id");
                    assert_eq!(headers[AUTHORIZATION], "Bearer app");
                    assert!(query.contains(&("type".to_string(), "live".to_string())));
                    assert!(query.contains(&("first".to_string(), "100".to_string())));
                    let streams: Vec<_> = query
                        .iter()
                        .filter(|(name, _)| name == "user_id")
                        .filter_map(|(_, user_id)| match user_id.as_str() {
                            "1" => Some(json!({
                                "user_id": "1",
                                "user_login": "erik",
                                "game_id": "509672",
                                "game_name": "IRL",
                                "type": "live",
                                "title": "Walking in Stockholm",
                                "viewer_count": 120,
                                "started_at": "2026-12-17T10:00:00Z",
                                "thumbnail_url": "https://static-cdn.jtvnw.net/previews-ttv/live_user_erik-{width}x{height}.jpg",
                            })),
                            "9" => Some(json!({
                                "user_id": "9",
                                "user_login": "bob",
                                "game_id": "509658",
                                "game_name": "Just Chatting",
                                "type": "live",
                                "title": "Chatting",
                                "viewer_count": 300,
                                "started_at": "2026-12-17T09:00:00Z",
                            })),
                            _ => None,
                        })
                        .collect();
                    Json(json!({"data": streams}))
                },
            ),
        )
        .route(
            "/subscriptions",
            get(
                |headers: HeaderMap, Query(query): Query<HashMap<String, String>>| async move {
                    assert_eq!(headers[AUTHORIZATION], "Bearer u");
                    assert_eq!(headers["client-id"], "id");
                    assert_eq!(query["user_id"], "42");
                    match query["broadcaster_id"].as_str() {
                        "1" => Json(json!({"data": [{"tier": "2000"}]})).into_response(),
                        "3" => StatusCode::INTERNAL_SERVER_ERROR.into_response(),
                        _ => StatusCode::NOT_FOUND.into_response(),
                    }
                },
            ),
        );
    let address = serve_local(router).await;
    format!("http://{address}")
}

pub(crate) fn twitch_app(twitch: &str) -> OAuthApp {
    OAuthApp {
        client_id: "id".to_string(),
        client_secret: "secret".to_string(),
        authorize_url: format!("{twitch}/authorize"),
        token_url: format!("{twitch}/token"),
        users_url: format!("{twitch}/users"),
        subscriptions_url: format!("{twitch}/subscriptions"),
        clips_url: format!("{twitch}/clips"),
        streams_url: format!("{twitch}/streams"),
    }
}
