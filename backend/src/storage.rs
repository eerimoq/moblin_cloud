use std::fs::{self, File};
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::sync::Arc;

use anyhow::{Context, Result};
use tokio::sync::Mutex;
use tokio::task::spawn_blocking;
use uuid::Uuid;

pub struct Storage {
    disk: Arc<Disk>,
    changing: Arc<Mutex<()>>,
}

impl Storage {
    pub async fn open(root: &Path) -> Result<Self> {
        let storage = Self {
            disk: Arc::new(Disk {
                root: root.to_path_buf(),
            }),
            changing: Arc::new(Mutex::new(())),
        };
        storage
            .change(Disk::probe)
            .await
            .with_context(|| format!("failed to write to the storage {}", root.display()))?;
        Ok(storage)
    }

    pub async fn save(&self, name: &str, data: &[u8]) -> Result<()> {
        let (name, data) = (name.to_string(), data.to_vec());
        self.change(move |disk| disk.save(&name, &data)).await
    }

    pub async fn read(&self, name: &str) -> Result<Option<Vec<u8>>> {
        let (disk, name) = (self.disk.clone(), name.to_string());
        spawn_blocking(move || disk.read(&name)).await?
    }

    pub async fn remove(&self, name: &str) -> Result<()> {
        let name = name.to_string();
        self.change(move |disk| disk.remove(&name)).await
    }

    pub async fn list(&self, directory: &str) -> Result<Vec<String>> {
        let (disk, directory) = (self.disk.clone(), directory.to_string());
        spawn_blocking(move || disk.list(&directory)).await?
    }

    async fn change(
        &self,
        change: impl FnOnce(&Disk) -> Result<()> + Send + 'static,
    ) -> Result<()> {
        let changing = self.changing.clone().lock_owned().await;
        let disk = self.disk.clone();
        spawn_blocking(move || {
            let _changing = changing;
            change(&disk)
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
