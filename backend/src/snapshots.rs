use std::time::Duration;

use anyhow::{Context, Result, bail};
use reqwest::header::CONTENT_TYPE;
use reqwest::{Client, Url};
use ring::digest::{SHA256, digest};
use rusty_s3::{Bucket, Credentials, S3Action, UrlStyle};

pub struct Storage {
    pub url: String,
    pub bucket: String,
    pub region: String,
    pub access_key_id: String,
    pub secret_access_key: String,
    pub public_url: String,
}

pub struct Snapshots {
    client: Client,
    bucket: Bucket,
    credentials: Credentials,
    public_url: String,
}

impl Snapshots {
    pub fn new(client: Client, storage: Storage) -> Result<Self> {
        let url = Url::parse(&storage.url).context("the S3 URL is not a URL")?;
        Url::parse(&storage.public_url).context("the pictures URL is not a URL")?;
        Ok(Self {
            client,
            bucket: Bucket::new(url, UrlStyle::Path, storage.bucket, storage.region)
                .context("the S3 URL and bucket make no bucket")?,
            credentials: Credentials::new(storage.access_key_id, storage.secret_access_key),
            public_url: storage.public_url.trim_end_matches('/').to_string(),
        })
    }

    pub fn key(place: &str, jpeg: &[u8]) -> String {
        let version = digest(&SHA256, jpeg).as_ref()[..8]
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect::<String>();
        format!("{place}/{version}.jpg")
    }

    pub fn url(&self, key: &str) -> String {
        format!("{}/{key}", self.public_url)
    }

    pub async fn put(&self, key: &str, jpeg: Vec<u8>) -> Result<()> {
        let url = self
            .bucket
            .put_object(Some(&self.credentials), key)
            .sign(Duration::from_secs(60));
        let response = self
            .client
            .put(url)
            .header(CONTENT_TYPE, "image/jpeg")
            .body(jpeg)
            .send()
            .await?;
        if !response.status().is_success() {
            bail!("storing {key} answered {}", response.status());
        }
        Ok(())
    }

    pub async fn delete(&self, key: &str) -> Result<()> {
        let url = self
            .bucket
            .delete_object(Some(&self.credentials), key)
            .sign(Duration::from_secs(60));
        let response = self.client.delete(url).send().await?;
        if !response.status().is_success() {
            bail!("deleting {key} answered {}", response.status());
        }
        Ok(())
    }
}
