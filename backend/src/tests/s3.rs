use std::collections::{BTreeMap, HashMap};
use std::sync::{Arc, Mutex};

use axum::Router;
use axum::body::Bytes;
use axum::extract::{Path, Query, State};
use axum::http::Method;
use axum::response::{IntoResponse, Response as Answer};

use super::*;
use crate::storage::Storage;

#[derive(Clone, Default)]
pub struct FakeS3 {
    pub objects: Arc<Mutex<BTreeMap<String, Vec<u8>>>>,
    pub failure: Arc<Mutex<Option<StatusCode>>>,
    url: String,
}

impl FakeS3 {
    pub async fn start() -> Self {
        let mut fake = Self::default();
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        fake.url = format!("http://{}", listener.local_addr().unwrap());
        let router = Router::new()
            .route("/bucket/", axum::routing::get(list))
            .route("/bucket/{*key}", axum::routing::any(object))
            .with_state(fake.clone());
        tokio::spawn(async move { axum::serve(listener, router).await });
        fake
    }

    pub fn s3(&self, prefix: &str) -> S3 {
        s3_at(&self.url, prefix)
    }

    pub fn keys(&self) -> Vec<String> {
        self.objects.lock().unwrap().keys().cloned().collect()
    }

    pub fn fail(&self, status: Option<StatusCode>) {
        *self.failure.lock().unwrap() = status;
    }

    fn refusal(&self, query: &HashMap<String, String>) -> Option<Answer> {
        assert!(query["X-Amz-Credential"].starts_with("key/"));
        assert!(query["X-Amz-Credential"].contains("/region/s3/"));
        let status = (*self.failure.lock().unwrap())?;
        Some((status, "<Error><Code>Failing</Code></Error>").into_response())
    }
}

fn s3_at(url: &str, prefix: &str) -> S3 {
    S3::new(
        Client::new(),
        Some(url.parse().unwrap()),
        "region".to_string(),
        "bucket".to_string(),
        prefix,
        Credentials::new("key", "secret"),
    )
    .unwrap()
}

async fn object(
    State(fake): State<FakeS3>,
    method: Method,
    Path(key): Path<String>,
    Query(query): Query<HashMap<String, String>>,
    body: Bytes,
) -> Answer {
    if let Some(refusal) = fake.refusal(&query) {
        return refusal;
    }
    let mut objects = fake.objects.lock().unwrap();
    match method {
        Method::PUT => {
            objects.insert(key, body.to_vec());
            StatusCode::OK.into_response()
        }
        Method::DELETE => {
            objects.remove(&key);
            StatusCode::NO_CONTENT.into_response()
        }
        _ => match objects.get(&key) {
            Some(data) => data.clone().into_response(),
            None => StatusCode::NOT_FOUND.into_response(),
        },
    }
}

async fn list(State(fake): State<FakeS3>, Query(query): Query<HashMap<String, String>>) -> Answer {
    if let Some(refusal) = fake.refusal(&query) {
        return refusal;
    }
    assert_eq!(query["delimiter"], "/");
    let prefix = &query["prefix"];
    let after = query.get("continuation-token").cloned().unwrap_or_default();
    let keys = fake
        .keys()
        .into_iter()
        .filter(|key| *key > after)
        .filter(|key| {
            key.strip_prefix(prefix)
                .is_some_and(|rest| !rest.contains('/'))
        })
        .collect::<Vec<_>>();
    let page = &keys[..keys.len().min(2)];
    let contents = page
        .iter()
        .map(|key| format!("<Contents><Key>{key}</Key></Contents>"))
        .collect::<String>();
    let more = if keys.len() > 2 {
        format!(
            "<IsTruncated>true</IsTruncated><NextContinuationToken>{}</NextContinuationToken>",
            page[1]
        )
    } else {
        "<IsTruncated>false</IsTruncated>".to_string()
    };
    format!(
        "<ListBucketResult xmlns=\"http://s3.amazonaws.com/doc/2006-03-01/\">{contents}{more}</ListBucketResult>"
    )
    .into_response()
}

#[tokio::test]
async fn files_are_saved_and_removed() {
    for (prefix, key) in [("", "a/b"), ("some/prefix", "some/prefix/a/b")] {
        let fake = FakeS3::start().await;
        let storage = Storage::open_bucket(fake.s3(prefix)).await.unwrap();
        assert_eq!(fake.keys(), Vec::<String>::new());
        assert_eq!(storage.list("a/").await.unwrap(), Vec::<String>::new());
        assert_eq!(storage.read("a/b").await.unwrap(), None);
        storage.save("a/b", b"first").await.unwrap();
        storage.save("a/b", b"second").await.unwrap();
        assert_eq!(fake.keys(), [key]);
        assert_eq!(storage.read("a/b").await.unwrap(), Some(b"second".to_vec()));
        assert_eq!(storage.list("a/").await.unwrap(), ["a/b"]);
        storage.remove("a/b").await.unwrap();
        storage.remove("a/b").await.unwrap();
        assert_eq!(fake.keys(), Vec::<String>::new());
    }
}

#[tokio::test]
async fn every_page_of_a_list_is_read() {
    let fake = FakeS3::start().await;
    let storage = Storage::open_bucket(fake.s3("p")).await.unwrap();
    let names = ["a/1-a", "a/1-b", "a/1-c", "a/1-d", "a/1-e"];
    for name in names.iter().chain(&["a/2-a", "a/c/d", "b/1-a"]) {
        storage.save(name, b"data").await.unwrap();
    }
    assert_eq!(storage.list("a/1-").await.unwrap(), names);
    assert_eq!(storage.list("a/").await.unwrap().len(), 6);
}

#[tokio::test]
async fn a_refusal_stops_the_start_and_an_outage_does_not() {
    let fake = FakeS3::start().await;
    for status in [StatusCode::FORBIDDEN, StatusCode::NOT_FOUND] {
        fake.fail(Some(status));
        assert!(Storage::open_bucket(fake.s3("")).await.is_err(), "{status}");
    }
    fake.fail(Some(StatusCode::SERVICE_UNAVAILABLE));
    let storage = Storage::open_bucket(fake.s3("")).await.unwrap();
    assert!(storage.save("a/b", b"data").await.is_err());
    assert!(storage.read("a/b").await.is_err());
    assert!(storage.list("a/").await.is_err());
    assert!(storage.remove("a/b").await.is_err());
    fake.fail(None);
    storage.save("a/b", b"data").await.unwrap();
    assert!(
        Storage::open_bucket(s3_at("http://127.0.0.1:1", ""))
            .await
            .is_ok()
    );
}

#[tokio::test]
async fn errors_have_no_signed_url() {
    let fake = FakeS3::start().await;
    fake.fail(Some(StatusCode::FORBIDDEN));
    for s3 in [fake.s3(""), s3_at("http://127.0.0.1:1", "")] {
        for error in [
            s3.save("a/b", Vec::new()).await.unwrap_err(),
            s3.read("a/b").await.unwrap_err(),
            s3.list("a/").await.unwrap_err(),
            s3.remove("a/b").await.unwrap_err(),
        ] {
            assert!(!format!("{error:#} {error:?}").contains("X-Amz"));
        }
    }
}

#[tokio::test]
async fn a_change_goes_on_when_its_caller_leaves() {
    let fake = FakeS3::start().await;
    let storage = Storage::open_bucket(fake.s3("")).await.unwrap();
    let objects = fake.objects.clone();
    {
        let mut save = std::pin::pin!(storage.save("a/b", b"data"));
        assert!(futures_util::poll!(save.as_mut()).is_pending());
    }
    storage.remove("a/c").await.unwrap();
    assert!(objects.lock().unwrap().contains_key("a/b"));
}

#[test]
fn aws_has_the_bucket_in_the_host() {
    let url = |bucket: &str| {
        let credentials = Credentials::new("key", "secret");
        S3::new(
            Client::new(),
            None,
            "eu-north-1".to_string(),
            bucket.to_string(),
            "",
            credentials,
        )
        .map(|s3| s3.bucket.base_url().to_string())
    };
    assert_eq!(
        url("banners").unwrap(),
        "https://banners.s3.eu-north-1.amazonaws.com/"
    );
    assert_eq!(
        url("my.banners").unwrap(),
        "https://s3.eu-north-1.amazonaws.com/my.banners/"
    );
    assert!(url("Bad Bucket").is_err());
}
