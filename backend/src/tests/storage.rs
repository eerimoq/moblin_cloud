use super::*;

#[test]
fn keys_are_paths_of_plain_names() {
    assert!(is_key("places/a-b_c/0123.jpg"));
    for key in [
        "",
        "/places",
        "places/",
        "places//a.jpg",
        "../a.jpg",
        "places/../a.jpg",
        "places/.a",
        "places/a b.jpg",
        "places\\a.jpg",
        &"a".repeat(201),
    ] {
        assert!(!is_key(key), "{key}");
    }
}

#[tokio::test]
async fn a_directory_keeps_reads_and_deletes_files() {
    let path = std::env::temp_dir().join(format!("moblin-cloud-storage-{}", Uuid::new_v4()));
    let storage = Storage::directory(path.clone(), "http://localhost/api").unwrap();
    assert_eq!(
        storage.url("places/a/b.jpg"),
        "http://localhost/api/storage/places/a/b.jpg"
    );
    assert_eq!(storage.read("places/a/b.jpg").await, None);
    storage
        .put("places/a/b.jpg", b"one".to_vec())
        .await
        .unwrap();
    storage
        .put("places/a/c.jpg", b"two".to_vec())
        .await
        .unwrap();
    assert_eq!(storage.read("places/a/b.jpg").await, Some(b"one".to_vec()));
    assert_eq!(storage.read("places/a/../a/b.jpg").await, None);
    assert!(storage.put("../b.jpg", b"out".to_vec()).await.is_err());
    assert!(storage.delete("../b.jpg").await.is_err());
    storage.delete("places/a/b.jpg").await.unwrap();
    storage.delete("places/a/b.jpg").await.unwrap();
    assert_eq!(storage.read("places/a/b.jpg").await, None);
    assert!(path.join("places/a").exists());
    storage.delete("places/a/c.jpg").await.unwrap();
    assert!(path.exists() && !path.join("places").exists());
    std::fs::remove_dir_all(path).unwrap();
}

#[test]
fn only_pictures_are_served_as_pictures() {
    assert_eq!(content_type("places/a/b.jpg"), "image/jpeg");
    assert_eq!(content_type("places/a/b.html"), "application/octet-stream");
}
