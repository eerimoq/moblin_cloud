use std::fs::{self, File};
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::str::FromStr;
use std::sync::Arc;

use anyhow::{Context, Result};
use log::warn;
use tokio::sync::Mutex;
use tokio::task::spawn_blocking;
use uuid::Uuid;

use crate::s3::{Refused, S3};

#[derive(Clone, Debug, PartialEq)]
pub enum Location {
    Directory(PathBuf),
    Bucket { name: String, prefix: String },
}

impl FromStr for Location {
    type Err = String;

    fn from_str(value: &str) -> Result<Self, Self::Err> {
        match value.split_once("://") {
            _ if value.is_empty() => {
                Err("expected a directory or s3://<bucket>/<prefix>".to_string())
            }
            Some(("s3", rest)) => {
                let (name, prefix) = rest.split_once('/').unwrap_or((rest, ""));
                if name.is_empty() {
                    return Err("expected a bucket, like s3://<bucket>/<prefix>".to_string());
                }
                Ok(Self::Bucket {
                    name: name.to_string(),
                    prefix: prefix.trim_matches('/').to_string(),
                })
            }
            Some((scheme, _)) if !scheme.contains('/') => Err(format!(
                "{scheme}:// is not supported, expected a directory or s3://<bucket>/<prefix>"
            )),
            _ => Ok(Self::Directory(value.into())),
        }
    }
}

#[derive(Clone)]
enum Files {
    Disk(Arc<Disk>),
    Bucket(Arc<S3>),
}

pub struct Storage {
    files: Files,
    changing: Arc<Mutex<()>>,
}

impl Storage {
    fn new(files: Files) -> Self {
        Self {
            files,
            changing: Arc::new(Mutex::new(())),
        }
    }

    pub async fn open(root: &Path) -> Result<Self> {
        let disk = Arc::new(Disk {
            root: root.to_path_buf(),
        });
        let probed = disk.clone();
        spawn_blocking(move || probed.probe())
            .await?
            .with_context(|| format!("failed to write to the storage {}", root.display()))?;
        Ok(Self::new(Files::Disk(disk)))
    }

    pub async fn open_bucket(s3: S3) -> Result<Self> {
        if let Err(error) = s3.probe().await {
            if error.is::<Refused>() {
                return Err(error.context("failed to write to the S3 storage"));
            }
            warn!("the S3 storage can't be reached, starting anyway: {error:#}");
        }
        Ok(Self::new(Files::Bucket(Arc::new(s3))))
    }

    pub async fn save(&self, name: &str, data: &[u8]) -> Result<()> {
        let (name, data) = (name.to_string(), data.to_vec());
        match self.files.clone() {
            Files::Disk(disk) => self.change_disk(move || disk.save(&name, &data)).await,
            Files::Bucket(s3) => self.change(async move { s3.save(&name, data).await }).await,
        }
    }

    pub async fn read(&self, name: &str) -> Result<Option<Vec<u8>>> {
        match self.files.clone() {
            Files::Disk(disk) => {
                let name = name.to_string();
                spawn_blocking(move || disk.read(&name)).await?
            }
            Files::Bucket(s3) => s3.read(name).await,
        }
    }

    pub async fn remove(&self, name: &str) -> Result<()> {
        let name = name.to_string();
        match self.files.clone() {
            Files::Disk(disk) => self.change_disk(move || disk.remove(&name)).await,
            Files::Bucket(s3) => self.change(async move { s3.remove(&name).await }).await,
        }
    }

    pub async fn list(&self, prefix: &str) -> Result<Vec<String>> {
        match self.files.clone() {
            Files::Disk(disk) => {
                let directory = prefix
                    .rsplit_once('/')
                    .map_or("", |(directory, _)| directory);
                let directory = directory.to_string();
                let mut names = spawn_blocking(move || disk.list(&directory)).await??;
                names.retain(|name| name.starts_with(prefix));
                Ok(names)
            }
            Files::Bucket(s3) => s3.list(prefix).await,
        }
    }

    async fn change_disk(
        &self,
        change: impl FnOnce() -> Result<()> + Send + 'static,
    ) -> Result<()> {
        self.change(async { spawn_blocking(change).await? }).await
    }

    async fn change(
        &self,
        change: impl Future<Output = Result<()>> + Send + 'static,
    ) -> Result<()> {
        let changing = self.changing.clone().lock_owned().await;
        tokio::spawn(async move {
            let _changing = changing;
            change.await
        })
        .await?
    }
}

struct Disk {
    root: PathBuf,
}

impl Disk {
    fn probe(&self) -> Result<()> {
        let name = format!("{}.tmp", Uuid::new_v4());
        fs::create_dir_all(&self.root)?;
        self.save(&name, b"")?;
        self.remove(&name)
    }

    fn save(&self, name: &str, data: &[u8]) -> Result<()> {
        let path = self.root.join(name);
        let directory = path.parent().context("a file needs a directory")?;
        fs::create_dir_all(directory)?;
        let temporary = directory.join(format!("{}.tmp", Uuid::new_v4()));
        let saved = write(&temporary, data).and_then(|()| fs::rename(&temporary, &path));
        if saved.is_err() {
            let _ = fs::remove_file(&temporary);
        }
        saved?;
        File::open(directory)?.sync_all()?;
        File::open(&self.root)?.sync_all()?;
        Ok(())
    }

    fn read(&self, name: &str) -> Result<Option<Vec<u8>>> {
        match fs::read(self.root.join(name)) {
            Ok(data) => Ok(Some(data)),
            Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
            Err(error) => Err(error.into()),
        }
    }

    fn remove(&self, name: &str) -> Result<()> {
        match fs::remove_file(self.root.join(name)) {
            Err(error) if error.kind() != ErrorKind::NotFound => Err(error.into()),
            _ => Ok(()),
        }
    }

    fn list(&self, directory: &str) -> Result<Vec<String>> {
        let entries = match fs::read_dir(self.root.join(directory)) {
            Ok(entries) => entries,
            Err(error) if error.kind() == ErrorKind::NotFound => return Ok(Vec::new()),
            Err(error) => return Err(error.into()),
        };
        let mut names = Vec::new();
        for entry in entries {
            let entry = entry?;
            if entry.file_type()?.is_file() {
                names.push(format!(
                    "{directory}/{}",
                    entry.file_name().to_string_lossy()
                ));
            }
        }
        Ok(names)
    }
}

fn write(path: &Path, data: &[u8]) -> std::io::Result<()> {
    let mut file = File::create(path)?;
    file.write_all(data)?;
    file.sync_all()
}

#[cfg(test)]
#[path = "tests/storage.rs"]
pub mod tests;
