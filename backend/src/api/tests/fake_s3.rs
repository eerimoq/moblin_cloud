use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use axum::Router;
use axum::body::Bytes;
use axum::extract::{Path, Query, State};
use axum::http::header::CONTENT_TYPE;
use axum::http::{HeaderMap, StatusCode};
use axum::routing::put;

use super::serve_local;
use crate::snapshots::{Snapshots, Storage};

#[derive(Clone, Default)]
pub(crate) struct FakeS3 {
    pub objects: Arc<Mutex<HashMap<String, Vec<u8>>>>,
    pub down: Arc<Mutex<bool>>,
}

type Signed = Query<HashMap<String, String>>;

pub(crate) async fn start_s3() -> (Snapshots, FakeS3) {
    let fake = FakeS3::default();
    let router = Router::new()
        .route(
            "/pictures/{*key}",
            put(
                |State(fake): State<FakeS3>,
                 Path(key): Path<String>,
                 Query(query): Signed,
                 headers: HeaderMap,
                 body: Bytes| async move {
                    assert!(query["X-Amz-Credential"].starts_with("id/"));
                    assert!(query.contains_key("X-Amz-Signature"));
                    assert_eq!(headers[CONTENT_TYPE], "image/jpeg");
                    if *fake.down.lock().unwrap() {
                        return StatusCode::SERVICE_UNAVAILABLE;
                    }
                    fake.objects.lock().unwrap().insert(key, body.to_vec());
                    StatusCode::OK
                },
            )
            .get(
                |State(fake): State<FakeS3>, Path(key): Path<String>| async move {
                    fake.objects
                        .lock()
                        .unwrap()
                        .get(&key)
                        .cloned()
                        .ok_or(StatusCode::NOT_FOUND)
                },
            )
            .delete(
                |State(fake): State<FakeS3>, Path(key): Path<String>, Query(query): Signed| async move {
                    assert!(query.contains_key("X-Amz-Signature"));
                    if *fake.down.lock().unwrap() {
                        return StatusCode::SERVICE_UNAVAILABLE;
                    }
                    fake.objects.lock().unwrap().remove(&key);
                    StatusCode::NO_CONTENT
                },
            ),
        )
        .with_state(fake.clone());
    let address = serve_local(router).await;
    let snapshots = Snapshots::new(
        reqwest::Client::new(),
        Storage {
            url: format!("http://{address}"),
            bucket: "pictures".to_string(),
            region: "auto".to_string(),
            access_key_id: "id".to_string(),
            secret_access_key: "secret".to_string(),
            public_url: format!("http://{address}/pictures/"),
        },
    )
    .unwrap();
    (snapshots, fake)
}
