use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::time::Duration;

use anyhow::{Context, Result, bail};
use reqwest::header::CONTENT_TYPE;
use reqwest::{Client, Url};
use ring::digest::{SHA256, digest};
use rusty_s3::{Bucket, Credentials, S3Action, UrlStyle};
use uuid::Uuid;

pub struct Config {
    pub url: String,
    pub bucket: String,
    pub region: String,
    pub access_key_id: String,
    pub secret_access_key: String,
    pub public_url: String,
}

enum Place {
    S3 {
        client: Client,
        bucket: Bucket,
        credentials: Credentials,
    },
    Directory(PathBuf),
}

pub struct Storage {
    place: Place,
    public_url: String,
}

pub fn version(content: &[u8]) -> String {
    digest(&SHA256, content).as_ref()[..8]
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

fn is_key(key: &str) -> bool {
    key.len() <= 200
        && key.split('/').all(|part| {
            !part.is_empty()
                && !part.starts_with('.')
                && part
                    .bytes()
                    .all(|byte| byte.is_ascii_alphanumeric() || b"-_.".contains(&byte))
        })
}

pub fn content_type(key: &str) -> &'static str {
    if key.ends_with(".jpg") {
        "image/jpeg"
    } else {
        "application/octet-stream"
    }
}

impl Storage {
    pub fn s3(client: Client, config: Config) -> Result<Self> {
        let url = Url::parse(&config.url).context("the storage's S3 URL is not a URL")?;
        Url::parse(&config.public_url).context("the storage's URL is not a URL")?;
        Ok(Self {
            place: Place::S3 {
                client,
                bucket: Bucket::new(url, UrlStyle::Path, config.bucket, config.region)
                    .context("the S3 URL and bucket make no bucket")?,
                credentials: Credentials::new(config.access_key_id, config.secret_access_key),
            },
            public_url: config.public_url.trim_end_matches('/').to_string(),
        })
    }

    pub fn directory(path: PathBuf, backend_url: &str) -> Result<Self> {
        std::fs::create_dir_all(&path)
            .with_context(|| format!("failed to create {}", path.display()))?;
        Ok(Self {
            place: Place::Directory(path),
            public_url: format!("{backend_url}/storage"),
        })
    }

    pub fn url(&self, key: &str) -> String {
        format!("{}/{key}", self.public_url)
    }

    pub async fn put(&self, key: &str, content: Vec<u8>) -> Result<()> {
        if !is_key(key) {
            bail!("{key} is no key");
        }
        match &self.place {
            Place::S3 {
                client,
                bucket,
                credentials,
            } => {
                let url = bucket
                    .put_object(Some(credentials), key)
                    .sign(Duration::from_secs(60));
                let response = client
                    .put(url)
                    .header(CONTENT_TYPE, content_type(key))
                    .body(content)
                    .send()
                    .await?;
                if !response.status().is_success() {
                    bail!("storing {key} answered {}", response.status());
                }
            }
            Place::Directory(directory) => {
                let path = directory.join(key);
                let folder = path.parent().unwrap_or(directory);
                tokio::fs::create_dir_all(folder).await?;
                let written = folder.join(format!(".{}", Uuid::new_v4()));
                tokio::fs::write(&written, content).await?;
                tokio::fs::rename(&written, &path).await?;
            }
        }
        Ok(())
    }

    pub async fn delete(&self, key: &str) -> Result<()> {
        if !is_key(key) {
            bail!("{key} is no key");
        }
        match &self.place {
            Place::S3 {
                client,
                bucket,
                credentials,
            } => {
                let url = bucket
                    .delete_object(Some(credentials), key)
                    .sign(Duration::from_secs(60));
                let response = client.delete(url).send().await?;
                if !response.status().is_success() {
                    bail!("deleting {key} answered {}", response.status());
                }
            }
            Place::Directory(directory) => {
                let path = directory.join(key);
                match tokio::fs::remove_file(&path).await {
                    Err(error) if error.kind() != ErrorKind::NotFound => return Err(error.into()),
                    _ => {}
                }
                let mut folder = path.parent();
                while let Some(empty) = folder.filter(|folder| *folder != directory)
                    && tokio::fs::remove_dir(empty).await.is_ok()
                {
                    folder = empty.parent();
                }
            }
        }
        Ok(())
    }

    pub async fn read(&self, key: &str) -> Option<Vec<u8>> {
        let Place::Directory(directory) = &self.place else {
            return None;
        };
        if !is_key(key) {
            return None;
        }
        tokio::fs::read(Path::new(directory).join(key)).await.ok()
    }
}

#[cfg(test)]
#[path = "tests/storage.rs"]
mod tests;
