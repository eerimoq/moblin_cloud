use super::*;

pub fn temporary_directory(name: &str) -> PathBuf {
    let path = std::env::temp_dir().join(format!(
        "moblin-cloud-storage-{name}-{}",
        std::process::id()
    ));
    let _ = fs::remove_dir_all(&path);
    path
}

#[tokio::test]
async fn files_are_saved_and_removed() {
    let root = temporary_directory("files");
    let storage = Storage::open(&root).await.unwrap();
    assert_eq!(storage.list("a/").await.unwrap(), Vec::<String>::new());
    assert_eq!(storage.read("a/b").await.unwrap(), None);
    storage.save("a/b", b"first").await.unwrap();
    storage.save("a/b", b"second").await.unwrap();
    assert_eq!(storage.read("a/b").await.unwrap(), Some(b"second".to_vec()));
    assert_eq!(storage.list("a/").await.unwrap(), ["a/b"]);
    assert_eq!(storage.list("a/b").await.unwrap(), ["a/b"]);
    assert_eq!(storage.list("a/c").await.unwrap(), Vec::<String>::new());
    storage.remove("a/b").await.unwrap();
    storage.remove("a/b").await.unwrap();
    assert_eq!(storage.list("a/").await.unwrap(), Vec::<String>::new());
    assert_eq!(fs::read_dir(&root).unwrap().count(), 1);
    fs::remove_dir_all(&root).unwrap();
}

#[tokio::test]
async fn a_failed_save_leaves_nothing() {
    let root = temporary_directory("failed");
    let storage = Storage::open(&root).await.unwrap();
    fs::create_dir_all(root.join("a/b")).unwrap();
    assert!(storage.save("a/b", b"data").await.is_err());
    assert_eq!(storage.list("a/").await.unwrap(), Vec::<String>::new());
    fs::remove_dir_all(&root).unwrap();
}

#[tokio::test]
async fn a_storage_that_is_a_file_does_not_open() {
    let root = temporary_directory("not-a-directory");
    fs::write(&root, b"").unwrap();
    assert!(Storage::open(&root).await.is_err());
    fs::remove_file(&root).unwrap();
}

#[test]
fn the_storage_option_picks_the_kind() {
    let directory = |path: &str| Ok(Location::Directory(path.into()));
    let bucket = |name: &str, prefix: &str| {
        Ok(Location::Bucket {
            name: name.to_string(),
            prefix: prefix.to_string(),
        })
    };
    for (value, expected) in [
        ("/data/storage", directory("/data/storage")),
        ("storage", directory("storage")),
        ("s3://a", bucket("a", "")),
        ("s3://a/", bucket("a", "")),
        ("s3://a/b", bucket("a", "b")),
        ("s3://a/b/c/", bucket("a", "b/c")),
    ] {
        assert_eq!(value.parse::<Location>(), expected, "{value}");
    }
    for value in ["", "s3://", "s3:///a", "gs://a", "https://a/b"] {
        assert!(value.parse::<Location>().is_err(), "{value}");
    }
}
