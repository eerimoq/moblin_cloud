use std::fmt;
use std::time::Duration;

use anyhow::{Context, Result};
use reqwest::{Client, RequestBuilder, Response, StatusCode, Url};
use rusty_s3::actions::ListObjectsV2;
use rusty_s3::{Bucket, Credentials, S3Action, UrlStyle};
use uuid::Uuid;

const EXPIRES_IN: Duration = Duration::from_secs(300);

#[derive(Debug)]
pub struct Refused(String);

impl fmt::Display for Refused {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(&self.0)
    }
}

impl std::error::Error for Refused {}

pub struct S3 {
    client: Client,
    bucket: Bucket,
    prefix: String,
    credentials: Credentials,
}

async fn send(request: RequestBuilder, what: &str) -> Result<Response> {
    request
        .send()
        .await
        .map_err(reqwest::Error::without_url)
        .with_context(|| format!("failed to ask S3 to {what}"))
}

async fn checked(response: Response, what: &str) -> Result<Response> {
    let status = response.status();
    if status.is_success() {
        return Ok(response);
    }
    let body = response.text().await.unwrap_or_default();
    let code = body
        .split_once("<Code>")
        .and_then(|(_, rest)| rest.split_once("</Code>"))
        .map_or("no error code", |(code, _)| code);
    let message = format!("S3 refused to {what} ({status}): {code}");
    if status.is_server_error() || status == StatusCode::TOO_MANY_REQUESTS {
        anyhow::bail!(message);
    }
    Err(Refused(message).into())
}

impl S3 {
    pub fn new(
        client: Client,
        endpoint: Option<Url>,
        region: String,
        bucket: String,
        prefix: &str,
        credentials: Credentials,
    ) -> Result<Self> {
        let style = if endpoint.is_some() || bucket.contains('.') {
            UrlStyle::Path
        } else {
            UrlStyle::VirtualHost
        };
        let endpoint = match endpoint {
            Some(endpoint) => endpoint,
            None => format!("https://s3.{region}.amazonaws.com")
                .parse()
                .context("bad S3 region")?,
        };
        Ok(Self {
            client,
            bucket: Bucket::new(endpoint, style, bucket, region)
                .context("bad S3 bucket or endpoint")?,
            prefix: if prefix.is_empty() {
                String::new()
            } else {
                format!("{prefix}/")
            },
            credentials,
        })
    }

    pub async fn probe(&self) -> Result<()> {
        let name = format!("{}.tmp", Uuid::new_v4());
        self.save(&name, Vec::new()).await?;
        self.remove(&name).await
    }

    fn key(&self, name: &str) -> String {
        format!("{}{name}", self.prefix)
    }

    pub async fn save(&self, name: &str, data: Vec<u8>) -> Result<()> {
        let key = self.key(name);
        let url = self
            .bucket
            .put_object(Some(&self.credentials), &key)
            .sign(EXPIRES_IN);
        let what = format!("save {name}");
        checked(send(self.client.put(url).body(data), &what).await?, &what).await?;
        Ok(())
    }

    pub async fn read(&self, name: &str) -> Result<Option<Vec<u8>>> {
        let key = self.key(name);
        let url = self
            .bucket
            .get_object(Some(&self.credentials), &key)
            .sign(EXPIRES_IN);
        let what = format!("read {name}");
        let response = send(self.client.get(url), &what).await?;
        if response.status() == StatusCode::NOT_FOUND {
            return Ok(None);
        }
        let data = checked(response, &what)
            .await?
            .bytes()
            .await
            .map_err(reqwest::Error::without_url)?;
        Ok(Some(data.to_vec()))
    }

    pub async fn remove(&self, name: &str) -> Result<()> {
        let key = self.key(name);
        let url = self
            .bucket
            .delete_object(Some(&self.credentials), &key)
            .sign(EXPIRES_IN);
        let what = format!("remove {name}");
        let response = send(self.client.delete(url), &what).await?;
        if response.status() != StatusCode::NOT_FOUND {
            checked(response, &what).await?;
        }
        Ok(())
    }

    pub async fn list(&self, prefix: &str) -> Result<Vec<String>> {
        let key = self.key(prefix);
        let what = format!("list {prefix}");
        let mut names = Vec::new();
        let mut token: Option<String> = None;
        loop {
            let mut action = self.bucket.list_objects_v2(Some(&self.credentials));
            action.with_prefix(key.as_str());
            action.with_delimiter("/");
            if let Some(token) = &token {
                action.with_continuation_token(token.as_str());
            }
            let url = action.sign(EXPIRES_IN);
            let body = checked(send(self.client.get(url), &what).await?, &what)
                .await?
                .text()
                .await
                .map_err(reqwest::Error::without_url)?;
            let page = ListObjectsV2::parse_response(&body)
                .with_context(|| format!("unexpected answer when S3 was asked to {what}"))?;
            names.extend(
                page.contents
                    .iter()
                    .filter_map(|object| object.key.strip_prefix(&self.prefix))
                    .map(str::to_string),
            );
            token = page.next_continuation_token;
            if token.is_none() {
                return Ok(names);
            }
        }
    }
}

#[cfg(test)]
#[path = "tests/s3.rs"]
pub mod tests;
