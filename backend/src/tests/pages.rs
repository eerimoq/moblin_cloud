use std::path::Path;

use axum::http::StatusCode;

use super::*;
use crate::s3::tests::FakeS3;
use crate::{database, storage};

#[test]
fn settings_are_saved() {
    let path = database::tests::temporary_path("pages");
    let pages = Pages::new(Database::open(&path).unwrap(), None);
    let tips = Tips { amounts: vec![250] };
    let settings = Settings {
        currency: Some("SEK".to_string()),
        tips: Some(Feature::on(tips.clone())),
        message: Some("Hi".to_string()),
        ..Settings::default()
    };
    pages.set("a", settings.clone()).unwrap();
    pages.set("b", settings).unwrap();
    pages.set("b", Settings::default()).unwrap();
    let pages = Pages::new(Database::open(&path).unwrap(), None);
    assert_eq!(pages.get("a").tips(), Some(&tips));
    assert_eq!(pages.get("a").currency(), "SEK");
    assert_eq!(pages.get("a").message.as_deref(), Some("Hi"));
    assert_eq!(pages.get("b"), Settings::default());
    let count: u32 = pages
        .database
        .lock()
        .query_row("SELECT count(*) FROM pages", [], |row| row.get(0))
        .unwrap();
    assert_eq!(count, 1);
    database::tests::remove(&path);
}

#[test]
fn turned_off_features_keep_their_values() {
    let pages = Pages::new(Database::temporary(), None);
    let off = |amount| Settings {
        tips: Some(Feature {
            enabled: false,
            value: Tips {
                amounts: vec![amount],
            },
        }),
        sub_spins: Some(Feature {
            enabled: false,
            value: Tiers {
                tier1: 1,
                tier2: 2,
                tier3: 3,
            },
        }),
        ..Settings::default()
    };
    assert_eq!(pages.set("a", off(250)), Ok(off(250)));
    let settings = pages.get("a");
    assert_eq!(settings, off(250));
    assert_eq!(settings.tips(), None);
    assert_eq!(settings.sub_spins(), None);
    assert_eq!(pages.set("a", off(49)), Err(SettingsError::InvalidTips));
}

#[test]
fn effects_need_a_valid_price() {
    let pages = Pages::new(Database::temporary(), None);
    let effects = |price| Settings {
        effects: Some(Feature::on(Effects { price })),
        ..Settings::default()
    };
    assert_eq!(pages.set("a", effects(300)), Ok(effects(300)));
    assert_eq!(pages.get("a").effects(), Some(&Effects { price: 300 }));
    assert_eq!(
        pages.set("a", effects(49)),
        Err(SettingsError::InvalidEffects)
    );
}

#[tokio::test]
async fn images_are_saved() {
    let path = database::tests::temporary_path("page-images");
    let pages = Pages::new(Database::open(&path).unwrap(), None);
    assert_eq!(pages.look("a").image, None);
    let first = pages.set_image("a", b"first").await.unwrap();
    assert_eq!(first.len(), 16);
    let second = pages.set_image("a", b"second").await.unwrap();
    assert_ne!(first, second);
    pages.set_image("b", b"first").await.unwrap();
    pages.remove_image("b").await.unwrap();
    pages.set("a", Settings::default()).unwrap();
    let pages = Pages::new(Database::open(&path).unwrap(), None);
    assert_eq!(pages.look("a").image, Some(second.clone()));
    assert_eq!(pages.image("a").await, Some(b"second".to_vec()));
    assert_eq!(pages.image("b").await, None);
    database::tests::remove(&path);
}

async fn stored(path: &Path, root: &Path) -> Pages {
    let pages = Pages::new(
        Database::open(path).unwrap(),
        Some(Storage::open(root).await.unwrap()),
    );
    let _ = pages.prepare_images().await;
    pages
}

async fn files(pages: &Pages) -> Vec<String> {
    let mut names = pages
        .storage
        .as_ref()
        .unwrap()
        .list("banners/")
        .await
        .unwrap();
    names.sort();
    names
}

fn kept_in_database(pages: &Pages) -> u32 {
    pages
        .database
        .read()
        .query_row(
            "SELECT count(*) FROM page_images WHERE length(data) > 0",
            [],
            |row| row.get(0),
        )
        .unwrap()
}

#[tokio::test]
async fn images_are_saved_in_the_storage() {
    let path = database::tests::temporary_path("stored-images");
    let root = storage::tests::temporary_directory("images");
    let pages = stored(&path, &root).await;
    pages.set_image("a", b"first").await.unwrap();
    let other = pages.set_image("b", b"first").await.unwrap();
    let second = pages.set_image("a", b"second").await.unwrap();
    assert_eq!(pages.set_image("a", b"second").await.unwrap(), second);
    let names = [image_name("a", &second), image_name("b", &other)];
    assert_eq!(files(&pages).await, names);
    assert_eq!(kept_in_database(&pages), 0);
    drop(pages);
    let pages = stored(&path, &root).await;
    assert_eq!(files(&pages).await, names);
    assert_eq!(pages.look("a").image, Some(second));
    assert_eq!(pages.image("a").await, Some(b"second".to_vec()));
    pages.remove_image("a").await.unwrap();
    assert_eq!(pages.image("a").await, None);
    assert_eq!(files(&pages).await, names[1..]);
    pages
        .storage
        .as_ref()
        .unwrap()
        .remove(&names[1])
        .await
        .unwrap();
    assert_eq!(pages.image("b").await, None);
    database::tests::remove(&path);
    std::fs::remove_dir_all(&root).unwrap();
}

#[tokio::test]
async fn images_move_to_the_storage() {
    let path = database::tests::temporary_path("moved-images");
    let root = storage::tests::temporary_directory("moved");
    let pages = Pages::new(Database::open(&path).unwrap(), None);
    let first = pages.set_image("a", b"first").await.unwrap();
    let second = pages.set_image("b", b"second").await.unwrap();
    drop(pages);
    let storage = Storage::open(&root).await.unwrap();
    let names = [image_name("a", &first), image_name("b", &second)];
    storage.save(&names[0], b"first").await.unwrap();
    storage.save("banners/c-0.jpg", b"unused").await.unwrap();
    storage.save("banners/d.tmp", b"unfinished").await.unwrap();
    storage.save("others/e", b"other").await.unwrap();
    let pages = stored(&path, &root).await;
    assert_eq!(files(&pages).await, names);
    assert_eq!(storage.list("others/").await.unwrap(), ["others/e"]);
    assert_eq!(kept_in_database(&pages), 0);
    assert_eq!(pages.look("a").image, Some(first));
    assert_eq!(pages.image("a").await, Some(b"first".to_vec()));
    assert_eq!(pages.image("b").await, Some(b"second".to_vec()));
    drop(pages);
    let pages = Pages::new(Database::open(&path).unwrap(), None);
    assert_eq!(pages.image("a").await, None);
    pages.set_image("a", b"third").await.unwrap();
    assert_eq!(pages.image("a").await, Some(b"third".to_vec()));
    database::tests::remove(&path);
    std::fs::remove_dir_all(&root).unwrap();
}

#[tokio::test]
async fn images_move_to_a_bucket() {
    let path = database::tests::temporary_path("bucket-images");
    let fake = FakeS3::start().await;
    let pages = Pages::new(Database::open(&path).unwrap(), None);
    let first = pages.set_image("a", b"first").await.unwrap();
    drop(pages);
    for key in ["p/banners/c-0.jpg", "p/others/e", "banners/d-0.jpg"] {
        fake.objects.lock().unwrap().insert(key.to_string(), vec![]);
    }
    let pages = Pages::new(
        Database::open(&path).unwrap(),
        Some(Storage::open_bucket(fake.s3("p")).await.unwrap()),
    );
    fake.fail(Some(StatusCode::SERVICE_UNAVAILABLE));
    assert!(pages.prepare_images().await.is_err());
    assert_eq!(pages.image("a").await, Some(b"first".to_vec()));
    fake.fail(None);
    pages.prepare_images().await.unwrap();
    assert_eq!(kept_in_database(&pages), 0);
    let key = |version: &str| format!("p/{}", image_name("a", version));
    let others = ["banners/d-0.jpg".to_string(), "p/others/e".to_string()];
    let keys = |version: &str| vec![others[0].clone(), key(version), others[1].clone()];
    assert_eq!(fake.keys(), keys(&first));
    assert_eq!(pages.image("a").await, Some(b"first".to_vec()));
    let second = pages.set_image("a", b"second").await.unwrap();
    assert_eq!(fake.keys(), keys(&second));
    assert_eq!(pages.image("a").await, Some(b"second".to_vec()));
    pages.remove_image("a").await.unwrap();
    assert_eq!(fake.keys(), others);
    database::tests::remove(&path);
}

#[tokio::test]
async fn an_image_that_can_not_be_moved_stays_in_the_database() {
    let path = database::tests::temporary_path("unmoved-images");
    let root = storage::tests::temporary_directory("unmoved");
    let pages = Pages::new(Database::open(&path).unwrap(), None);
    pages.set_image("a", b"first").await.unwrap();
    drop(pages);
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join(IMAGES), b"").unwrap();
    let pages = stored(&path, &root).await;
    assert_eq!(pages.image("a").await, Some(b"first".to_vec()));
    assert_eq!(
        pages.set_image("a", b"second").await,
        Err(SettingsError::NotSaved)
    );
    assert_eq!(pages.image("a").await, Some(b"first".to_vec()));
    drop(pages);
    std::fs::remove_file(root.join(IMAGES)).unwrap();
    let pages = stored(&path, &root).await;
    assert_eq!(kept_in_database(&pages), 0);
    assert_eq!(pages.image("a").await, Some(b"first".to_vec()));
    database::tests::remove(&path);
    std::fs::remove_dir_all(&root).unwrap();
}

#[test]
fn currencies_are_validated() {
    let pages = Pages::new(Database::temporary(), None);
    let settings = |currency: &str| Settings {
        currency: Some(currency.to_string()),
        ..Settings::default()
    };
    assert_eq!(pages.set("a", settings(" sek ")), Ok(settings("SEK")));
    assert_eq!(pages.get("a").currency(), "SEK");
    assert_eq!(pages.set("a", settings("usd")), Ok(Settings::default()));
    assert_eq!(pages.get("a").currency(), "USD");
    assert_eq!(
        pages.set("a", settings("JPY")),
        Err(SettingsError::InvalidCurrency)
    );
}

#[test]
fn tips_are_validated() {
    let pages = Pages::new(Database::temporary(), None);
    let tips = |amounts: &[u32]| Settings {
        tips: Some(Feature::on(Tips {
            amounts: amounts.to_vec(),
        })),
        ..Settings::default()
    };
    assert_eq!(
        pages.set("a", tips(&[1000, 200, 500, 200])).unwrap(),
        tips(&[200, 500, 1000])
    );
    assert_eq!(pages.get("a").tips().unwrap().amounts, [200, 500, 1000]);
    for amounts in [
        &[][..],
        &[100, 200, 300, 400, 500, 600],
        &[49, 200],
        &[10_000_001],
    ] {
        assert_eq!(
            pages.set("a", tips(amounts)),
            Err(SettingsError::InvalidTips)
        );
    }
}

#[test]
fn spins_are_validated() {
    let pages = Pages::new(Database::temporary(), None);
    let spin = |options: &[(u32, u32)]| Settings {
        spin: Some(Feature::on(Spin {
            options: options
                .iter()
                .map(|(spins, price)| SpinOption {
                    spins: *spins,
                    price: *price,
                })
                .collect(),
        })),
        ..Settings::default()
    };
    assert_eq!(
        pages.set("a", spin(&[(2, 800), (1, 500)])),
        Ok(spin(&[(1, 500), (2, 800)]))
    );
    assert_eq!(
        pages.set("a", spin(&[(1, 800), (1, 500), (1, 500)])),
        Ok(spin(&[(1, 500), (1, 500), (1, 800)]))
    );
    for options in [
        &[(1, 49)][..],
        &[(0, 500)],
        &[(11, 500)],
        &[],
        &[(1, 1), (2, 2), (3, 3), (4, 4), (5, 5), (6, 6)],
    ] {
        assert_eq!(
            pages.set("a", spin(options)),
            Err(SettingsError::InvalidSpin)
        );
    }
}

#[test]
fn sub_spins_are_validated() {
    let pages = Pages::new(Database::temporary(), None);
    let sub_spins = |tier1, tier2, tier3| Settings {
        sub_spins: Some(Feature::on(Tiers {
            tier1,
            tier2,
            tier3,
        })),
        ..Settings::default()
    };
    assert_eq!(pages.set("a", sub_spins(1, 5, 10)), Ok(sub_spins(1, 5, 10)));
    assert_eq!(
        pages.set("a", sub_spins(0, 0, 100)),
        Ok(sub_spins(0, 0, 100))
    );
    for (tier1, tier2, tier3) in [(0, 0, 0), (101, 5, 10), (1, 5, 101)] {
        assert_eq!(
            pages.set("a", sub_spins(tier1, tier2, tier3)),
            Err(SettingsError::InvalidTiers)
        );
    }
    let sub_spins = sub_spins(1, 0, 10).sub_spins.unwrap().value;
    assert_eq!(
        [None, Some(1), Some(2), Some(3)].map(|tier| sub_spins.allowance(tier)),
        [0, 1, 0, 10]
    );
}

#[test]
fn pages_are_validated() {
    let pages = Pages::new(Database::temporary(), None);
    let page = |message: &str, accent: &str, font: &str| Settings {
        message: Some(message.to_string()),
        accent: Some(accent.to_string()),
        font: Some(font.to_string()),
        ..Settings::default()
    };
    assert_eq!(
        pages.set("a", page(" Hi! ", "purple", "serif")),
        Ok(Settings {
            message: Some("Hi!".to_string()),
            accent: Some("purple".to_string()),
            font: Some("serif".to_string()),
            ..Settings::default()
        })
    );
    assert_eq!(
        pages.set("a", page("", "#A1B2c3", "rounded")),
        Ok(Settings {
            accent: Some("#a1b2c3".to_string()),
            ..Settings::default()
        })
    );
    assert_eq!(
        pages.set("a", page("  ", "blue", "rounded")),
        Ok(Settings::default())
    );
    assert_eq!(pages.get("a"), Settings::default());
    assert!(
        pages
            .set("a", page(&"å".repeat(300), "red", "pixel"))
            .is_ok()
    );
    for (message, accent, font) in [
        ("a".repeat(301), "red", "mono"),
        (String::new(), "teal", "mono"),
        (String::new(), "#12345", "mono"),
        (String::new(), "#12345g", "mono"),
        (String::new(), "123456", "mono"),
        (String::new(), "red", "comic"),
    ] {
        assert_eq!(
            pages.set("a", page(&message, accent, font)),
            Err(SettingsError::InvalidPage)
        );
    }
}

#[test]
fn prices_are_formatted() {
    assert_eq!(format_price(50), "0.50");
    assert_eq!(format_price(205), "2.05");
    assert_eq!(format_price(10_000_000), "100000.00");
}

impl<T> Feature<T> {
    pub fn on(value: T) -> Self {
        Self {
            enabled: true,
            value,
        }
    }
}

#[test]
fn videos_are_validated() {
    let media = |price, seconds| Media {
        price,
        seconds,
        moderated: true,
    };
    assert_eq!(media(300, 30).normalize(), Some(media(300, 30)));
    assert_eq!(media(50, 5).normalize(), Some(media(50, 5)));
    assert_eq!(media(300, 600).normalize(), Some(media(300, 600)));
    assert_eq!(media(49, 30).normalize(), None);
    assert_eq!(media(300, 4).normalize(), None);
    assert_eq!(media(300, 601).normalize(), None);
    let settings: Settings =
        serde_json::from_str(r#"{"media":{"price":300,"seconds":30}}"#).unwrap();
    assert_eq!(settings.media(), Some(&media(300, 30)));
    let pages = Pages::new(Database::temporary(), None);
    let invalid = Settings {
        media: Some(Feature::on(media(300, 0))),
        ..Settings::default()
    };
    assert_eq!(pages.set("a", invalid), Err(SettingsError::InvalidMedia));
}
