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
    assert_eq!(storage.list("a").await.unwrap(), Vec::<String>::new());
    assert_eq!(storage.read("a/b").await.unwrap(), None);
    storage.save("a/b", b"first").await.unwrap();
    storage.save("a/b", b"second").await.unwrap();
    assert_eq!(storage.read("a/b").await.unwrap(), Some(b"second".to_vec()));
    assert_eq!(storage.list("a").await.unwrap(), ["a/b"]);
    storage.remove("a/b").await.unwrap();
    storage.remove("a/b").await.unwrap();
    assert_eq!(storage.list("a").await.unwrap(), Vec::<String>::new());
    assert_eq!(fs::read_dir(&root).unwrap().count(), 1);
    fs::remove_dir_all(&root).unwrap();
}

#[tokio::test]
async fn a_failed_save_leaves_nothing() {
    let root = temporary_directory("failed");
    let storage = Storage::open(&root).await.unwrap();
    fs::create_dir_all(root.join("a/b")).unwrap();
    assert!(storage.save("a/b", b"data").await.is_err());
    assert_eq!(storage.list("a").await.unwrap(), Vec::<String>::new());
    fs::remove_dir_all(&root).unwrap();
}

#[tokio::test]
async fn a_storage_that_is_a_file_does_not_open() {
    let root = temporary_directory("not-a-directory");
    fs::write(&root, b"").unwrap();
    assert!(Storage::open(&root).await.is_err());
    fs::remove_file(&root).unwrap();
}
