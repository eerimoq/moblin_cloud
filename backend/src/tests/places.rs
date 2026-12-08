use super::*;

fn place(name: &str, date: Option<&str>) -> NewPlace {
    NewPlace {
        latitude: 59.33,
        longitude: 18.07,
        name: name.to_string(),
        date: date.map(str::to_string),
        text: None,
        links: Vec::new(),
    }
}

fn at(name: &str, latitude: f64, longitude: f64) -> NewPlace {
    NewPlace {
        latitude,
        longitude,
        ..place(name, None)
    }
}

fn tile_of(latitude: f64, longitude: f64, z: u8) -> (u32, u32) {
    let (x, y) = mercator(latitude, longitude);
    let size = f64::from(1u32 << z);
    ((x * size) as u32, (y * size) as u32)
}

fn names(places: &Places, z: u8, x: u32, y: u32) -> Vec<String> {
    let mut names: Vec<String> = places
        .tile(z, x, y)
        .unwrap()
        .places
        .iter()
        .map(|entry| match entry {
            TileEntry::Place(pin) => pin.name.clone(),
            TileEntry::Cluster { count, .. } => count.to_string(),
        })
        .collect();
    names.sort();
    names
}

impl Places {
    fn unkept(database: Arc<Database>) -> Self {
        Self {
            kept: Duration::ZERO,
            ..Self::new(database)
        }
    }
}

fn link(url: &str) -> Link {
    Link {
        url: url.to_string(),
        description: None,
    }
}

#[test]
fn places_are_trimmed_and_checked() {
    let normalized = NewPlace {
        name: "  Stockholm ".to_string(),
        date: Some(" 2024-02-29 ".to_string()),
        text: Some("   ".to_string()),
        links: vec![
            Link {
                url: " https://youtu.be/dQw4w9WgXcQ ".to_string(),
                description: Some("  The harbour ".to_string()),
            },
            Link {
                url: String::new(),
                description: Some("Nowhere".to_string()),
            },
            Link {
                url: "https://example.com".to_string(),
                description: Some("  ".to_string()),
            },
        ],
        ..place("", None)
    }
    .normalize()
    .unwrap();
    assert_eq!(normalized.name, "Stockholm");
    assert_eq!(normalized.date.as_deref(), Some("2024-02-29"));
    assert_eq!(normalized.text, None);
    assert_eq!(
        normalized.links,
        [
            Link {
                url: "https://youtu.be/dQw4w9WgXcQ".to_string(),
                description: Some("The harbour".to_string()),
            },
            link("https://example.com"),
        ]
    );
    let invalid = [
        place("", None),
        place(&"x".repeat(101), None),
        place("Stockholm", Some("2023-02-29")),
        place("Stockholm", Some("2024-13-01")),
        place("Stockholm", Some("2024-1-01")),
        place("Stockholm", Some("+024-01-01")),
        place("Stockholm", Some("yesterday")),
        NewPlace {
            latitude: 90.1,
            ..place("Stockholm", None)
        },
        NewPlace {
            longitude: -180.1,
            ..place("Stockholm", None)
        },
        NewPlace {
            latitude: f64::NAN,
            ..place("Stockholm", None)
        },
        NewPlace {
            text: Some("x".repeat(1001)),
            ..place("Stockholm", None)
        },
        NewPlace {
            links: vec![link("http://example.com/a.jpg")],
            ..place("Stockholm", None)
        },
        NewPlace {
            links: vec![link("javascript:alert(1)")],
            ..place("Stockholm", None)
        },
        NewPlace {
            links: vec![link(&format!("https://example.com/{}", "x".repeat(500)))],
            ..place("Stockholm", None)
        },
        NewPlace {
            links: vec![link("https://example.com"); 11],
            ..place("Stockholm", None)
        },
        NewPlace {
            links: vec![Link {
                url: "https://example.com".to_string(),
                description: Some("x".repeat(101)),
            }],
            ..place("Stockholm", None)
        },
    ];
    for place in invalid {
        assert_eq!(
            place.clone().normalize(),
            Err(PlaceError::Invalid),
            "{place:?}"
        );
    }
    assert!(place(&"å".repeat(100), None).normalize().is_ok());
    assert!(
        NewPlace {
            links: vec![
                Link {
                    url: "https://example.com".to_string(),
                    description: Some("å".repeat(100)),
                };
                10
            ],
            text: Some("x".repeat(1000)),
            latitude: -90.0,
            longitude: 180.0,
            ..place("Stockholm", None)
        }
        .normalize()
        .is_ok()
    );
}

#[test]
fn places_are_listed_newest_first_and_undated_last() {
    let places = Places::new(Database::memory());
    assert!(!places.any("page"));
    assert!(places.list("page").is_empty());
    places.add("page", place("Undated", None)).unwrap();
    places
        .add("page", place("Old", Some("2020-05-01")))
        .unwrap();
    places
        .add("page", place("New", Some("2025-01-15")))
        .unwrap();
    places.add("other", place("Elsewhere", None)).unwrap();
    assert!(places.any("page"));
    let names: Vec<String> = places
        .list("page")
        .into_iter()
        .map(|place| place.details.name)
        .collect();
    assert_eq!(names, ["New", "Old", "Undated"]);
}

#[test]
fn places_are_updated_and_removed_only_on_their_page() {
    let places = Places::new(Database::memory());
    let added = places.add("page", place("Stockholm", None)).unwrap();
    assert_eq!(
        places.update("other", &added.id, place("Oslo", None)),
        Err(PlaceError::Unknown)
    );
    assert_eq!(places.remove("other", &added.id), Err(PlaceError::Unknown));
    assert_eq!(
        places.update("page", &added.id, place("", None)),
        Err(PlaceError::Invalid)
    );
    let updated = places
        .update(
            "page",
            &added.id,
            NewPlace {
                text: Some("Rainy".to_string()),
                links: vec![
                    link("https://example.com/a.jpg"),
                    Link {
                        url: "https://youtu.be/dQw4w9WgXcQ".to_string(),
                        description: Some("The ferry".to_string()),
                    },
                ],
                ..place("Oslo", Some("2024-06-01"))
            },
        )
        .unwrap();
    assert_eq!(updated.id, added.id);
    assert_eq!(places.list("page"), [updated]);
    assert_eq!(places.remove("page", &added.id), Ok(()));
    assert_eq!(places.remove("page", &added.id), Err(PlaceError::Unknown));
    assert!(!places.any("page"));
}

#[test]
fn a_page_has_at_most_500_places() {
    let places = Places::new(Database::memory());
    for index in 0..500 {
        places
            .add("page", place(&format!("Place {index}"), None))
            .unwrap();
    }
    assert_eq!(
        places.add("page", place("One more", None)),
        Err(PlaceError::Full)
    );
    assert!(places.add("other", place("Elsewhere", None)).is_ok());
}

#[test]
fn positions_are_web_mercator() {
    assert_eq!(mercator(0.0, 0.0), (0.5, 0.5));
    let (x, y) = mercator(59.33, 18.07);
    assert!((x - 0.550_194).abs() < 1e-6);
    assert!((y - 0.294_06).abs() < 1e-4);
    let (x, y) = mercator(90.0, -180.0);
    assert_eq!(x, 0.0);
    assert!(y < 1e-6);
    let (x, y) = mercator(-90.0, 180.0);
    assert!(x < 1.0 && x > 0.999);
    assert!(y < 1.0 && y > 0.999);
}

#[test]
fn a_tile_clusters_the_places_that_share_a_cell() {
    let places = Places::unkept(Database::memory());
    places.add("erik", at("Stockholm", 59.33, 18.07)).unwrap();
    places.add("anna", at("Solna", 59.36, 18.0)).unwrap();
    places.add("erik", at("Sydney", -33.87, 151.21)).unwrap();
    assert_eq!(names(&places, 0, 0, 0), ["2", "Sydney"]);
    let TileEntry::Cluster {
        latitude,
        longitude,
        ..
    } = places
        .tile(0, 0, 0)
        .unwrap()
        .places
        .iter()
        .find(|entry| matches!(entry, TileEntry::Cluster { .. }))
        .cloned()
        .unwrap()
    else {
        unreachable!()
    };
    assert!((latitude - 59.345).abs() < 1e-9);
    assert!((longitude - 18.035).abs() < 1e-9);
    assert_eq!(names(&places, 1, 1, 0), ["2"]);
    assert_eq!(names(&places, 1, 1, 1), ["Sydney"]);
    assert!(names(&places, 1, 0, 0).is_empty());
    let (x, y) = tile_of(59.33, 18.07, 8);
    assert_eq!(names(&places, 8, x, y), ["Solna", "Stockholm"]);
    let (x, y) = tile_of(59.33, 18.07, 14);
    assert_eq!(names(&places, 14, x, y), ["Stockholm"]);
    let stockholm = places.tile(14, x, y).unwrap();
    let TileEntry::Place(pin) = &stockholm.places[0] else {
        unreachable!()
    };
    assert_eq!(
        (pin.page.as_str(), pin.latitude, pin.longitude, &pin.date),
        ("erik", 59.33, 18.07, &None)
    );
}

#[test]
fn the_deepest_tiles_have_every_place() {
    let places = Places::unkept(Database::memory());
    places.add("erik", place("Here", None)).unwrap();
    places.add("anna", place("Here too", None)).unwrap();
    let (x, y) = tile_of(59.33, 18.07, 17);
    assert_eq!(names(&places, 17, x, y), ["2"]);
    let (x, y) = tile_of(59.33, 18.07, 18);
    assert_eq!(names(&places, 18, x, y), ["Here", "Here too"]);
    assert!(places.tile(19, 0, 0).is_none());
    assert!(places.tile(2, 4, 0).is_none());
    assert!(places.tile(2, 0, 4).is_none());
    assert!(places.tile(2, 3, 3).is_some());
}

#[test]
fn a_moved_place_changes_tile() {
    let places = Places::unkept(Database::memory());
    let added = places.add("erik", at("Stockholm", 59.33, 18.07)).unwrap();
    assert_eq!(names(&places, 1, 1, 0), ["Stockholm"]);
    places
        .update("erik", &added.id, at("Sydney", -33.87, 151.21))
        .unwrap();
    assert!(names(&places, 1, 1, 0).is_empty());
    assert_eq!(names(&places, 1, 1, 1), ["Sydney"]);
    places.remove("erik", &added.id).unwrap();
    assert!(names(&places, 1, 1, 1).is_empty());
}

#[test]
fn tiles_are_kept_a_while() {
    let places = Places::new(Database::memory());
    assert!(names(&places, 0, 0, 0).is_empty());
    assert!(places.tile(0, 0, 0).unwrap().latest.is_empty());
    places.add("erik", place("Stockholm", None)).unwrap();
    assert!(names(&places, 0, 0, 0).is_empty());
    assert!(places.tile(0, 0, 0).unwrap().latest.is_empty());
    assert_eq!(names(&places, 1, 1, 0), ["Stockholm"]);
}

#[test]
fn a_tiles_latest_places_are_newest_first_from_every_page() {
    let places = Places::unkept(Database::memory());
    places.add("erik", place("Undated", None)).unwrap();
    places
        .add("erik", place("Old", Some("2020-05-01")))
        .unwrap();
    places
        .add("anna", place("New", Some("2025-01-15")))
        .unwrap();
    places.add("erik", at("Elsewhere", -33.87, 151.21)).unwrap();
    let tile = places.tile(1, 1, 0).unwrap();
    let found: Vec<(&str, &str, Option<&str>)> = tile
        .latest
        .iter()
        .map(|pin| (pin.page.as_str(), pin.name.as_str(), pin.date.as_deref()))
        .collect();
    assert_eq!(
        found,
        [
            ("anna", "New", Some("2025-01-15")),
            ("erik", "Old", Some("2020-05-01")),
            ("erik", "Undated", None)
        ]
    );
    for index in 0..60 {
        places
            .add("many", place(&format!("Place {index}"), Some("2026-01-01")))
            .unwrap();
    }
    let tile = places.tile(1, 1, 0).unwrap();
    assert_eq!(tile.latest.len(), 50);
    assert_eq!(tile.latest[0].name, "Place 59");
}

fn linked(name: &str, urls: &[&str]) -> NewPlace {
    NewPlace {
        links: urls
            .iter()
            .map(|url| Link {
                url: url.to_string(),
                description: None,
            })
            .collect(),
        ..place(name, None)
    }
}

#[test]
fn a_picture_is_the_first_linked_image() {
    let picture = |urls: &[&str]| picture(&linked("Tokyo", urls).links);
    assert_eq!(
        picture(&[
            "https://youtu.be/dQw4w9WgXcQ",
            "https://example.com/blog/tokyo",
            "https://example.com/photos/Beach.JPG?size=large",
            "https://example.com/b.png"
        ])
        .as_deref(),
        Some("https://example.com/photos/Beach.JPG?size=large")
    );
    assert_eq!(
        picture(&["https://example.com/a.avif#top"]).as_deref(),
        Some("https://example.com/a.avif#top")
    );
    assert_eq!(picture(&[]), None);
    assert_eq!(
        picture(&[
            "http://example.com/a.jpg",
            "https://example.com/a.jpg/more",
            "https://example.com/tokyo?file=a.jpg",
            "not a link"
        ]),
        None
    );
}

#[test]
fn a_tiles_places_and_latest_places_have_their_picture() {
    let places = Places::unkept(Database::memory());
    places
        .add(
            "erik",
            linked(
                "Stockholm",
                &["https://youtu.be/dQw4w9WgXcQ", "https://example.com/a.webp"],
            ),
        )
        .unwrap();
    places.add("erik", at("Sydney", -33.87, 151.21)).unwrap();
    let pictures = |pins: Vec<Pin>| -> Vec<(String, Option<String>)> {
        let mut pictures: Vec<(String, Option<String>)> = pins
            .into_iter()
            .map(|pin| (pin.name, pin.picture))
            .collect();
        pictures.sort();
        pictures
    };
    let expected = [
        (
            "Stockholm".to_string(),
            Some("https://example.com/a.webp".to_string()),
        ),
        ("Sydney".to_string(), None),
    ];
    assert_eq!(
        pictures(places.tile(0, 0, 0).unwrap().latest.clone()),
        expected
    );
    let shallow = places
        .tile(0, 0, 0)
        .unwrap()
        .places
        .iter()
        .map(|entry| match entry {
            TileEntry::Place(pin) => pin.clone(),
            TileEntry::Cluster { .. } => unreachable!(),
        })
        .collect();
    assert_eq!(pictures(shallow), expected);
    let (x, y) = tile_of(59.33, 18.07, 18);
    let TileEntry::Place(pin) = &places.tile(18, x, y).unwrap().places[0] else {
        unreachable!()
    };
    assert_eq!(pin.picture.as_deref(), Some("https://example.com/a.webp"));
}
