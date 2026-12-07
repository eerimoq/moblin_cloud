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
