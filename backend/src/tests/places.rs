use super::*;

fn place(name: &str, date: Option<&str>) -> NewPlace {
    NewPlace {
        latitude: 59.33,
        longitude: 18.07,
        name: name.to_string(),
        date: date.map(str::to_string),
        end_date: None,
        text: None,
        picture: None,
        links: Vec::new(),
        spots: Vec::new(),
        tags: Vec::new(),
    }
}

fn between(name: &str, date: Option<&str>, end_date: &str) -> NewPlace {
    NewPlace {
        end_date: Some(end_date.to_string()),
        ..place(name, date)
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
        .tile((z, x, y), &[], &Days::default(), false)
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

#[derive(Deserialize)]
struct ListedPlace {
    id: String,
    public: bool,
    #[serde(flatten)]
    details: NewPlace,
}

#[derive(Deserialize)]
struct ListedPlaces {
    places: Vec<ListedPlace>,
}

impl Places {
    fn list(&self, page: &str) -> Vec<Place> {
        serde_json::from_str::<ListedPlaces>(&self.list_json(page, true))
            .unwrap()
            .places
            .into_iter()
            .map(|place| Place {
                id: place.id,
                public: place.public,
                details: place.details,
            })
            .collect()
    }

    pub(crate) fn shown(&self, page: &str, place: NewPlace) -> Result<Place, PlaceError> {
        let mut place = self.add(page, place)?;
        self.publish_undated(page, std::slice::from_ref(&place.id));
        place.public = true;
        Ok(place)
    }

    pub(crate) fn show(&self, page: &str) {
        let ids: Vec<String> = self.list(page).into_iter().map(|place| place.id).collect();
        self.publish_undated(page, &ids);
    }

    fn publish_undated(&self, page: &str, ids: &[String]) {
        let set_date = |id: &String, from: Option<&str>, to: Option<&str>| {
            self.database
                .lock()
                .execute(
                    "UPDATE places SET date = ?3 WHERE id = ?1 AND date IS ?2",
                    params![id, from, to],
                )
                .unwrap()
                > 0
        };
        let undated: Vec<&String> = ids
            .iter()
            .filter(|id| set_date(id, None, Some("1900-01-01")))
            .collect();
        self.publish(page, ids, true).unwrap();
        for id in undated {
            set_date(id, Some("1900-01-01"), None);
        }
    }

    fn shown_all(&self, page: &str, places: Vec<NewPlace>) -> Result<Vec<Place>, PlaceError> {
        let mut places = self.add_all(page, places, false)?;
        let ids: Vec<String> = places.iter().map(|place| place.id.clone()).collect();
        self.publish_undated(page, &ids);
        for place in &mut places {
            place.public = true;
        }
        Ok(places)
    }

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
        ..Link::default()
    }
}

#[test]
fn places_are_trimmed_and_checked() {
    let normalized = NewPlace {
        name: "  Stockholm ".to_string(),
        date: Some(" 2024-02-29 ".to_string()),
        end_date: Some(" 2024-03-02 ".to_string()),
        text: Some("   ".to_string()),
        links: vec![
            Link {
                url: " https://youtu.be/dQw4w9WgXcQ ".to_string(),
                description: Some("  The harbour ".to_string()),
                ..Link::default()
            },
            Link {
                url: String::new(),
                description: Some("Nowhere".to_string()),
                ..Link::default()
            },
            Link {
                url: "https://example.com".to_string(),
                description: Some("  ".to_string()),
                ..Link::default()
            },
        ],
        ..place("", None)
    }
    .normalize()
    .unwrap();
    assert_eq!(normalized.name, "Stockholm");
    assert_eq!(normalized.date.as_deref(), Some("2024-02-29"));
    assert_eq!(normalized.end_date.as_deref(), Some("2024-03-02"));
    assert_eq!(
        between("Stockholm", Some("2024-02-29"), "2024-02-29")
            .normalize()
            .unwrap()
            .end_date,
        None
    );
    assert_eq!(
        between("Stockholm", Some("2024-02-29"), "  ")
            .normalize()
            .unwrap()
            .end_date,
        None
    );
    assert_eq!(normalized.text, None);
    assert_eq!(
        normalized.links,
        [
            Link {
                url: "https://youtu.be/dQw4w9WgXcQ".to_string(),
                description: Some("The harbour".to_string()),
                ..Link::default()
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
        between("Stockholm", Some("2024-02-29"), "2024-02-28"),
        between("Stockholm", Some("2024-02-29"), "2024-02-30"),
        between("Stockholm", Some("2024-02-29"), "later"),
        between("Stockholm", None, "2024-02-29"),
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
                ..Link::default()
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
                    ..Link::default()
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

fn spot(name: Option<&str>, latitude: f64, longitude: f64) -> Spot {
    Spot {
        latitude,
        longitude,
        name: name.map(String::from),
        picture: None,
    }
}

fn shot(picture: &str) -> Spot {
    Spot {
        picture: Some(picture.to_string()),
        ..spot(None, 35.71, 139.8)
    }
}

fn in_spot(url: &str, spot: usize) -> Link {
    Link {
        spot: Some(spot),
        ..link(url)
    }
}

#[test]
fn a_place_is_refused_at_its_eleventh_tag() {
    let numbered = |count: usize| (0..count).map(|tag| tag.to_string()).collect::<Vec<_>>();
    assert_eq!(super::tags(numbered(10)), Ok(numbered(10)));
    assert_eq!(super::tags(numbered(11)), Err(PlaceError::Invalid));
    assert_eq!(super::tags(numbered(300_000)), Err(PlaceError::Invalid));
    assert_eq!(
        super::tags(vec![" #Food ".to_string(); 300_000]),
        Ok(vec!["food".to_string()])
    );
}

#[test]
fn places_are_listed_with_their_stored_links_and_spots() {
    let places = Places::new(Database::temporary());
    assert_eq!(places.list_json("page", false), r#"{"places":[]}"#);
    let tokyo = places
        .shown(
            "page",
            NewPlace {
                links: vec![in_spot("https://clips.twitch.tv/First", 0)],
                spots: vec![Spot {
                    name: Some("Senso-ji".to_string()),
                    ..shot("https://example.com/gate.jpg")
                }],
                tags: vec!["food".to_string()],
                ..place("Tokyo \"east\"", Some("2026-05-01"))
            },
        )
        .unwrap();
    let oslo = places.shown("page", place("Oslo", None)).unwrap();
    places
        .database
        .lock()
        .execute("UPDATE places SET updated_at = 1700000000", [])
        .unwrap();
    assert_eq!(
        places.list_json("page", false),
        format!(
            r#"{{"places":[{{"id":"{}","latitude":59.33,"longitude":18.07,"name":"Tokyo \"east\"","date":"2026-05-01","picture":null,"updatedAt":1700000000,"links":[{{"url":"https://clips.twitch.tv/First","spot":0}}],"spots":[{{"latitude":35.71,"longitude":139.8,"name":"Senso-ji","picture":"https://example.com/gate.jpg"}}],"tags":["food"]}},{{"id":"{}","latitude":59.33,"longitude":18.07,"name":"Oslo","picture":null,"updatedAt":1700000000,"links":[],"spots":[],"tags":[]}}]}}"#,
            tokyo.id, oslo.id
        )
    );
}

#[test]
fn a_place_has_named_spots_its_links_are_in() {
    let places = Places::new(Database::temporary());
    let added = places
        .shown(
            "page",
            NewPlace {
                links: vec![
                    in_spot("https://clips.twitch.tv/First", 1),
                    link("https://example.com"),
                    in_spot("https://clips.twitch.tv/Second", 0),
                    in_spot("https://clips.twitch.tv/Third", 1),
                ],
                spots: vec![
                    spot(Some("  Senso-ji "), 35.71, 139.8),
                    spot(Some("  "), -90.0, 180.0),
                    spot(None, 35.66, 139.7),
                ],
                ..place("Tokyo", None)
            },
        )
        .unwrap();
    assert_eq!(
        serde_json::to_value(&added.details).unwrap(),
        serde_json::json!({
            "latitude": 59.33,
            "longitude": 18.07,
            "name": "Tokyo",
            "picture": null,
            "links": [
                {"url": "https://clips.twitch.tv/First", "spot": 1},
                {"url": "https://example.com"},
                {"url": "https://clips.twitch.tv/Second", "spot": 0},
                {"url": "https://clips.twitch.tv/Third", "spot": 1}
            ],
            "spots": [
                {"latitude": 35.71, "longitude": 139.8, "name": "Senso-ji"},
                {"latitude": -90.0, "longitude": 180.0},
                {"latitude": 35.66, "longitude": 139.7}
            ],
            "tags": []
        })
    );
    assert_eq!(places.list("page"), std::slice::from_ref(&added));
    let moved = places
        .update(
            "page",
            &added.id,
            NewPlace {
                links: vec![in_spot("https://example.com", 0)],
                spots: vec![spot(Some("Shibuya"), 1.5, -2.5)],
                ..place("Tokyo", Some("2025-06-01"))
            },
        )
        .unwrap();
    assert_eq!(places.list("page"), [moved]);
    let invalid = [
        NewPlace {
            links: vec![in_spot("https://example.com", 0)],
            ..place("Tokyo", None)
        },
        NewPlace {
            links: vec![in_spot("https://example.com", 1)],
            spots: vec![spot(None, 0.0, 0.0)],
            ..place("Tokyo", None)
        },
        NewPlace {
            spots: vec![spot(None, 90.1, 0.0)],
            ..place("Tokyo", None)
        },
        NewPlace {
            spots: vec![spot(None, 0.0, -180.1)],
            ..place("Tokyo", None)
        },
        NewPlace {
            spots: vec![spot(None, f64::NAN, 0.0)],
            ..place("Tokyo", None)
        },
        NewPlace {
            spots: vec![spot(Some(&"x".repeat(101)), 0.0, 0.0)],
            ..place("Tokyo", None)
        },
        NewPlace {
            spots: vec![spot(None, 0.0, 0.0); 11],
            ..place("Tokyo", None)
        },
        NewPlace {
            spots: vec![shot("http://example.com/a.jpg")],
            ..place("Tokyo", None)
        },
        NewPlace {
            spots: vec![shot("https://youtu.be/dQw4w9WgXcQ")],
            ..place("Tokyo", None)
        },
        NewPlace {
            spots: vec![shot("https://example.com/a.gif")],
            ..place("Tokyo", None)
        },
        NewPlace {
            spots: vec![shot(&format!(
                "https://example.com/{}.jpg",
                "x".repeat(500)
            ))],
            ..place("Tokyo", None)
        },
    ];
    for place in invalid {
        assert_eq!(
            place.clone().normalize(),
            Err(PlaceError::Invalid),
            "{place:?}"
        );
    }
    assert!(
        NewPlace {
            spots: vec![spot(Some(&"å".repeat(100)), 0.0, 0.0); 10],
            ..place("Tokyo", None)
        }
        .normalize()
        .is_ok()
    );
    assert_eq!(
        NewPlace {
            spots: vec![shot(" https://example.com/Gate.PNG?size=large "), shot(" ")],
            ..place("Tokyo", None)
        }
        .normalize()
        .unwrap()
        .spots,
        [
            shot("https://example.com/Gate.PNG?size=large"),
            spot(None, 35.71, 139.8)
        ]
    );
}

#[test]
fn places_are_listed_newest_first_and_undated_last() {
    let places = Places::new(Database::temporary());
    assert!(!places.any("page"));
    assert!(places.list("page").is_empty());
    places.shown("page", place("Undated", None)).unwrap();
    places
        .shown("page", place("Old", Some("2020-05-01")))
        .unwrap();
    places
        .shown("page", place("New", Some("2025-01-15")))
        .unwrap();
    places.shown("other", place("Elsewhere", None)).unwrap();
    assert!(places.any("page"));
    let names: Vec<String> = places
        .list("page")
        .into_iter()
        .map(|place| place.details.name)
        .collect();
    assert_eq!(names, ["New", "Old", "Undated"]);
}

#[test]
fn a_place_keeps_its_last_day() {
    let places = Places::new(Database::temporary());
    let added = places
        .shown("page", between("Stay", Some("2025-01-15"), "2025-01-20"))
        .unwrap();
    assert_eq!(added.details.end_date.as_deref(), Some("2025-01-20"));
    assert_eq!(places.list("page"), std::slice::from_ref(&added));
    let longer = places
        .update(
            "page",
            &added.id,
            between("Stay", Some("2025-01-15"), "2025-02-01"),
        )
        .unwrap();
    assert_eq!(longer.details.end_date.as_deref(), Some("2025-02-01"));
    assert_eq!(places.list("page"), [longer]);
    let day = places
        .update("page", &added.id, place("Stay", Some("2025-01-15")))
        .unwrap();
    assert_eq!(day.details.end_date, None);
    assert_eq!(places.list("page"), [day]);
}

#[test]
fn places_are_updated_and_removed_only_on_their_page() {
    let places = Places::new(Database::temporary());
    let added = places.shown("page", place("Stockholm", None)).unwrap();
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
                        ..Link::default()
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
fn several_places_are_removed_only_on_their_page() {
    let places = Places::new(Database::temporary());
    let stockholm = places.shown("page", place("Stockholm", None)).unwrap();
    let oslo = places
        .shown(
            "page",
            NewPlace {
                tags: vec!["norway".to_string()],
                ..place("Oslo", None)
            },
        )
        .unwrap();
    let kept = places.shown("page", place("Bergen", None)).unwrap();
    let other = places.shown("other", place("Turku", None)).unwrap();
    assert_eq!(
        places.remove_all(
            "page",
            &[
                stockholm.id.clone(),
                oslo.id.clone(),
                other.id.clone(),
                "gone".to_string()
            ]
        ),
        Ok(2)
    );
    assert_eq!(places.list("page"), [kept]);
    assert_eq!(places.list("other"), [other]);
    assert_eq!(places.tags(""), Vec::<TagCount>::new());
    assert_eq!(places.remove_all("page", &[stockholm.id]), Ok(0));
}

#[test]
fn a_page_has_at_most_500_places() {
    let places = Places::new(Database::temporary());
    for index in 0..500 {
        places
            .shown("page", place(&format!("Place {index}"), None))
            .unwrap();
    }
    assert_eq!(
        places.shown("page", place("One more", None)),
        Err(PlaceError::Full(500))
    );
    assert!(places.shown("other", place("Elsewhere", None)).is_ok());
}

#[test]
fn places_are_added_together_or_not_at_all() {
    let places = Places::new(Database::temporary());
    places.shown("page", place("Before", None)).unwrap();
    let added = places
        .shown_all(
            "page",
            vec![
                place(" Porto ", Some("2023-05-01")),
                tagged("Lisbon", &["Portugal"]),
            ],
        )
        .unwrap();
    assert_eq!(added.len(), 2);
    assert_eq!(added[0].details.name, "Porto");
    assert_eq!(added[1].details.tags, ["portugal"]);
    let mut names: Vec<String> = places
        .list("page")
        .into_iter()
        .map(|place| place.details.name)
        .collect();
    names.sort();
    assert_eq!(names, ["Before", "Lisbon", "Porto"]);
    assert_eq!(
        places.shown_all("page", vec![place("Madrid", None), place(" ", None)]),
        Err(PlaceError::InvalidAt(1))
    );
    assert_eq!(places.list("page").len(), 3);
    assert_eq!(places.shown_all("page", Vec::new()), Ok(Vec::new()));
}

#[test]
fn places_added_together_count_towards_the_500() {
    let places = Places::new(Database::temporary());
    places
        .shown_all(
            "page",
            (0..499)
                .map(|index| place(&format!("Place {index}"), None))
                .collect(),
        )
        .unwrap();
    assert_eq!(
        places.shown_all("page", vec![place("One", None), place("Two", None)]),
        Err(PlaceError::Full(500))
    );
    assert_eq!(places.list("page").len(), 499);
    assert_eq!(
        places
            .shown_all("page", vec![place("Last", None)])
            .unwrap()
            .len(),
        1
    );
    assert_eq!(
        places.shown("page", place("One more", None)),
        Err(PlaceError::Full(500))
    );
}

#[test]
fn the_most_places_of_a_page_are_counted() {
    let places = Places::new(Database::temporary());
    assert_eq!(places.most(), 0);
    places.shown("page", place("First", None)).unwrap();
    let second = places.shown("page", place("Second", None)).unwrap();
    places.shown("page", place("Third", None)).unwrap();
    places.shown("other", place("Elsewhere", None)).unwrap();
    assert_eq!(places.most(), 3);
    places.remove("page", &second.id).unwrap();
    assert_eq!(places.most(), 2);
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
fn cells_interleave_the_position() {
    assert_eq!(cell(85.0511, -180.0), 0);
    assert_eq!(cell(0.0, 0.0), 824633720832);
    assert_eq!(cell(0.0, 90.0), 893353197568);
    assert_eq!(cell(-90.0, 180.0), 1099511627775);
}

#[test]
fn a_tile_counts_at_most_100_places_in_a_cell() {
    let places = Places::unkept(Database::temporary());
    for index in 0..150 {
        places
            .shown("erik", place(&format!("Place {index}"), None))
            .unwrap();
    }
    places.shown("erik", at("Sydney", -33.87, 151.21)).unwrap();
    assert_eq!(names(&places, 0, 0, 0), ["100", "Sydney"]);
    let (x, y) = tile_of(59.33, 18.07, 18);
    assert_eq!(names(&places, 18, x, y).len(), 100);
    let tile = places.latest(tile_view((0, 0, 0)), &[], &Days::default(), false, false);
    assert_eq!(tile.latest.len(), 50);
    assert_eq!(tile.latest[0].name, "Sydney");
    assert_eq!(tile.latest[1].name, "Place 149");
}

#[test]
fn a_tile_clusters_the_places_that_share_a_cell() {
    let places = Places::unkept(Database::temporary());
    places.shown("erik", at("Stockholm", 59.33, 18.07)).unwrap();
    places.shown("anna", at("Solna", 59.36, 18.0)).unwrap();
    places.shown("erik", at("Sydney", -33.87, 151.21)).unwrap();
    assert_eq!(names(&places, 0, 0, 0), ["2", "Sydney"]);
    let TileEntry::Cluster {
        latitude,
        longitude,
        south,
        west,
        north,
        east,
        ..
    } = places
        .tile((0, 0, 0), &[], &Days::default(), false)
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
    assert_eq!([south, west, north, east], [59.33, 18.0, 59.36, 18.07]);
    assert_eq!(names(&places, 1, 1, 0), ["2"]);
    assert_eq!(names(&places, 1, 1, 1), ["Sydney"]);
    assert!(names(&places, 1, 0, 0).is_empty());
    let (x, y) = tile_of(59.33, 18.07, 8);
    assert_eq!(names(&places, 8, x, y), ["Solna", "Stockholm"]);
    let (x, y) = tile_of(59.33, 18.07, 14);
    assert_eq!(names(&places, 14, x, y), ["Stockholm"]);
    let stockholm = places
        .tile((14, x, y), &[], &Days::default(), false)
        .unwrap();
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
    let places = Places::unkept(Database::temporary());
    places.shown("erik", place("Here", None)).unwrap();
    places.shown("anna", place("Here too", None)).unwrap();
    let (x, y) = tile_of(59.33, 18.07, 17);
    assert_eq!(names(&places, 17, x, y), ["2"]);
    let (x, y) = tile_of(59.33, 18.07, 18);
    assert_eq!(names(&places, 18, x, y), ["Here", "Here too"]);
    assert!(
        places
            .tile((19, 0, 0), &[], &Days::default(), false)
            .is_none()
    );
    assert!(
        places
            .tile((2, 4, 0), &[], &Days::default(), false)
            .is_none()
    );
    assert!(
        places
            .tile((2, 0, 4), &[], &Days::default(), false)
            .is_none()
    );
    assert!(
        places
            .tile((2, 3, 3), &[], &Days::default(), false)
            .is_some()
    );
}

#[test]
fn a_moved_place_changes_tile() {
    let places = Places::unkept(Database::temporary());
    let added = places.shown("erik", at("Stockholm", 59.33, 18.07)).unwrap();
    assert_eq!(names(&places, 1, 1, 0), ["Stockholm"]);
    places
        .update(
            "erik",
            &added.id,
            NewPlace {
                date: Some("2025-06-01".to_string()),
                ..at("Sydney", -33.87, 151.21)
            },
        )
        .unwrap();
    assert!(names(&places, 1, 1, 0).is_empty());
    assert_eq!(names(&places, 1, 1, 1), ["Sydney"]);
    places.remove("erik", &added.id).unwrap();
    assert!(names(&places, 1, 1, 1).is_empty());
}

#[test]
fn tiles_are_kept_a_while() {
    let places = Places::new(Database::temporary());
    assert!(names(&places, 0, 0, 0).is_empty());
    places.shown("erik", place("Stockholm", None)).unwrap();
    assert!(names(&places, 0, 0, 0).is_empty());
    assert_eq!(names(&places, 1, 1, 0), ["Stockholm"]);
}

#[test]
fn a_tiles_latest_places_are_newest_first_from_every_page() {
    let places = Places::unkept(Database::temporary());
    places.shown("erik", place("Undated", None)).unwrap();
    places
        .shown("erik", place("Old", Some("2020-05-01")))
        .unwrap();
    places
        .shown("anna", between("New", Some("2025-01-15"), "2025-01-20"))
        .unwrap();
    places
        .shown("erik", at("Elsewhere", -33.87, 151.21))
        .unwrap();
    let tile = places.latest(tile_view((1, 1, 0)), &[], &Days::default(), false, false);
    let found: Vec<(&str, &str, Option<&str>, Option<&str>)> = tile
        .latest
        .iter()
        .map(|pin| {
            (
                pin.page.as_str(),
                pin.name.as_str(),
                pin.date.as_deref(),
                pin.end_date.as_deref(),
            )
        })
        .collect();
    assert_eq!(
        found,
        [
            ("anna", "New", Some("2025-01-15"), Some("2025-01-20")),
            ("erik", "Old", Some("2020-05-01"), None),
            ("erik", "Undated", None, None)
        ]
    );
    for index in 0..60 {
        places
            .shown("many", place(&format!("Place {index}"), Some("2026-01-01")))
            .unwrap();
    }
    let tile = places.latest(tile_view((1, 1, 0)), &[], &Days::default(), false, false);
    assert_eq!(tile.latest.len(), 50);
    assert_eq!(tile.latest[0].name, "Place 59");
}

fn set_updated(places: &Places, id: &str, at: u64) {
    places
        .database
        .lock()
        .execute(
            "UPDATE places SET updated_at = ?2 WHERE id = ?1",
            params![id, at],
        )
        .unwrap();
}

fn updated_at(places: &Places, id: &str) -> u64 {
    places
        .database
        .lock()
        .query_row("SELECT updated_at FROM places WHERE id = ?1", [id], |row| {
            row.get(0)
        })
        .unwrap()
}

fn latest_names(places: &Places, days: &Days, updated: bool) -> Vec<String> {
    places
        .latest(tile_view((1, 1, 0)), &[], days, false, updated)
        .latest
        .iter()
        .map(|pin| pin.name.clone())
        .collect()
}

#[test]
fn a_place_is_updated_when_added_and_on_every_save() {
    let places = Places::new(Database::temporary());
    let before = now();
    let added = places.shown("erik", place("Stockholm", None)).unwrap();
    assert!((before..=now()).contains(&updated_at(&places, &added.id)));
    for saved in [
        place("Solna", Some("2020-01-01")),
        place("Solna", Some("2020-01-01")),
    ] {
        set_updated(&places, &added.id, 100);
        let before = now();
        places.update("erik", &added.id, saved).unwrap();
        assert!((before..=now()).contains(&updated_at(&places, &added.id)));
    }
    set_updated(&places, &added.id, 100);
    assert_eq!(
        places.update("other", &added.id, place("Oslo", None)),
        Err(PlaceError::Unknown)
    );
    assert_eq!(updated_at(&places, &added.id), 100);
}

#[test]
fn a_tiles_latest_places_can_be_the_most_recently_updated_first() {
    let places = Places::new(Database::temporary());
    let old = places
        .shown("erik", place("Old", Some("2020-05-01")))
        .unwrap();
    let new = places
        .shown("anna", place("New", Some("2025-01-15")))
        .unwrap();
    let undated = places.shown("erik", place("Undated", None)).unwrap();
    let soon = places
        .shown("erik", place("Soon", Some("2031-02-01")))
        .unwrap();
    let later = places
        .shown("anna", place("Later", Some("2031-03-01")))
        .unwrap();
    set_updated(&places, &old.id, 500);
    set_updated(&places, &new.id, 100);
    set_updated(&places, &undated.id, 300);
    set_updated(&places, &soon.id, 200);
    set_updated(&places, &later.id, 400);
    assert_eq!(
        latest_names(&places, &Days::default(), false),
        ["Later", "Soon", "New", "Old", "Undated"]
    );
    assert_eq!(
        latest_names(&places, &Days::default(), true),
        ["Old", "Later", "Undated", "Soon", "New"]
    );
    assert_eq!(
        latest_names(&places, &days(None, Some("2025-01-15")), true),
        ["Old", "Undated", "New"]
    );
    assert_eq!(
        latest_names(&places, &after("2025-01-15"), false),
        ["Soon", "Later"]
    );
    assert_eq!(
        latest_names(&places, &after("2025-01-15"), true),
        ["Later", "Soon"]
    );
    let tile = places
        .tile((1, 1, 0), &[], &Days::default(), false)
        .unwrap();
    let latest = places.latest(tile_view((1, 1, 0)), &[], &Days::default(), false, true);
    assert_eq!(latest.latest[0].updated_at, Some(500));
    assert!(matches!(
        tile.places[..],
        [TileEntry::Cluster {
            count: 5,
            updated_at: 500,
            ..
        }]
    ));
    places
        .update("anna", &new.id, place("New", Some("2025-01-15")))
        .unwrap();
    assert_eq!(
        latest_names(&places, &Days::default(), true),
        ["New", "Old", "Later", "Undated", "Soon"]
    );
}

#[test]
fn a_tiles_pins_and_groups_say_when_they_were_last_updated() {
    let places = Places::unkept(Database::temporary());
    let stockholm = places.shown("erik", at("Stockholm", 59.33, 18.07)).unwrap();
    let solna = places.shown("anna", at("Solna", 59.36, 18.0)).unwrap();
    let sydney = places.shown("erik", at("Sydney", -33.87, 151.21)).unwrap();
    set_updated(&places, &stockholm.id, 300);
    set_updated(&places, &solna.id, 700);
    set_updated(&places, &sydney.id, 200);
    let mut updated: Vec<u64> = places
        .tile((0, 0, 0), &[], &Days::default(), false)
        .unwrap()
        .places
        .iter()
        .map(|entry| match entry {
            TileEntry::Place(pin) => pin.updated_at.unwrap(),
            TileEntry::Cluster { updated_at, .. } => *updated_at,
        })
        .collect();
    updated.sort();
    assert_eq!(updated, [200, 700]);
}

#[test]
fn a_tiles_group_names_the_first_two_of_its_pages() {
    let places = Places::unkept(Database::temporary());
    let pages = |places: &Places| {
        let tile = places
            .tile((0, 0, 0), &[], &Days::default(), false)
            .unwrap();
        let [TileEntry::Cluster { pages, .. }] = &tile.places[..] else {
            unreachable!()
        };
        let mut pages = pages.clone();
        pages.sort();
        pages
    };
    places.shown("erik", at("Stockholm", 59.33, 18.07)).unwrap();
    places.shown("erik", at("Nacka", 59.31, 18.16)).unwrap();
    assert_eq!(pages(&places), ["erik"]);
    places.shown("anna", at("Solna", 59.36, 18.0)).unwrap();
    assert_eq!(pages(&places), ["anna", "erik"]);
    places.shown("bo", at("Lidingö", 59.36, 18.15)).unwrap();
    let named = pages(&places);
    assert_eq!(named.len(), 2);
    assert_ne!(named[0], named[1]);
}

#[test]
fn places_updated_in_the_same_second_are_last_added_first() {
    let places = Places::unkept(Database::temporary());
    for name in ["First", "Second", "Third"] {
        let added = places
            .shown("erik", place(name, Some("2020-01-01")))
            .unwrap();
        set_updated(&places, &added.id, 100);
    }
    assert_eq!(
        latest_names(&places, &Days::default(), true),
        ["Third", "Second", "First"]
    );
}

fn linked(name: &str, urls: &[&str]) -> NewPlace {
    NewPlace {
        links: urls
            .iter()
            .map(|url| Link {
                url: url.to_string(),
                description: None,
                ..Link::default()
            })
            .collect(),
        ..place(name, None)
    }
}

#[test]
fn the_first_image_is_the_first_linked_image() {
    let picture =
        |urls: &[&str]| first_image(&serde_json::to_string(&linked("Tokyo", urls).links).unwrap());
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
    assert_eq!(first_image("not links"), None);
}

fn pictured(name: &str, picture: &str) -> NewPlace {
    NewPlace {
        picture: Some(picture.to_string()),
        ..place(name, None)
    }
}

#[test]
fn a_picture_is_a_link_to_an_image() {
    assert_eq!(
        pictured("Tokyo", " https://example.com/photos/Beach.JPG?size=large ")
            .normalize()
            .unwrap()
            .picture
            .as_deref(),
        Some("https://example.com/photos/Beach.JPG?size=large")
    );
    assert_eq!(pictured("Tokyo", "  ").normalize().unwrap().picture, None);
    for picture in [
        "http://example.com/a.jpg",
        "https://example.com/a.jpg/more",
        "https://example.com/tokyo?file=a.jpg",
        "https://youtu.be/dQw4w9WgXcQ",
        "https://example.com/a.gif",
        "https://example.com/a.GIF?size=large",
        "not a link",
    ] {
        assert_eq!(
            pictured("Tokyo", picture).normalize(),
            Err(PlaceError::Invalid)
        );
    }
    assert_eq!(
        pictured(
            "Tokyo",
            &format!("https://example.com/{}.jpg", "a".repeat(500))
        )
        .normalize(),
        Err(PlaceError::Invalid)
    );
}

#[test]
fn a_linked_image_is_not_the_picture() {
    let places = Places::unkept(Database::temporary());
    places
        .shown("erik", linked("Stockholm", &["https://example.com/a.webp"]))
        .unwrap();
    assert_eq!(places.list("erik")[0].details.picture, None);
    assert_eq!(
        places
            .latest(tile_view((0, 0, 0)), &[], &Days::default(), false, false)
            .latest[0]
            .picture,
        None
    );
}

#[test]
fn a_picture_is_kept_and_changed() {
    let places = Places::unkept(Database::temporary());
    let added = places
        .shown("erik", pictured("Stockholm", "https://example.com/a.webp"))
        .unwrap();
    assert_eq!(
        places.list("erik")[0].details.picture.as_deref(),
        Some("https://example.com/a.webp")
    );
    places
        .update(
            "erik",
            &added.id,
            NewPlace {
                date: Some("2025-06-01".to_string()),
                ..pictured("Stockholm", "https://example.com/b.png")
            },
        )
        .unwrap();
    assert_eq!(
        places.list("erik")[0].details.picture.as_deref(),
        Some("https://example.com/b.png")
    );
    places
        .update("erik", &added.id, place("Stockholm", Some("2025-06-01")))
        .unwrap();
    assert_eq!(places.list("erik")[0].details.picture, None);
}

#[test]
fn a_tiles_places_and_latest_places_have_their_picture() {
    let places = Places::unkept(Database::temporary());
    places
        .shown(
            "erik",
            NewPlace {
                picture: Some("https://example.com/a.webp".to_string()),
                ..linked(
                    "Stockholm",
                    &["https://youtu.be/dQw4w9WgXcQ", "https://example.com/b.webp"],
                )
            },
        )
        .unwrap();
    places.shown("erik", at("Sydney", -33.87, 151.21)).unwrap();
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
        pictures(
            places
                .latest(tile_view((0, 0, 0)), &[], &Days::default(), false, false)
                .latest
                .clone()
        ),
        expected
    );
    let shallow = places
        .tile((0, 0, 0), &[], &Days::default(), false)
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
    let TileEntry::Place(pin) = &places
        .tile((18, x, y), &[], &Days::default(), false)
        .unwrap()
        .places[0]
    else {
        unreachable!()
    };
    assert_eq!(pin.picture.as_deref(), Some("https://example.com/a.webp"));
}

fn tagged(name: &str, tags: &[&str]) -> NewPlace {
    NewPlace {
        tags: tags.iter().map(|tag| tag.to_string()).collect(),
        ..place(name, None)
    }
}

fn tagged_on(name: &str, date: &str, tags: &[&str]) -> NewPlace {
    NewPlace {
        date: Some(date.to_string()),
        ..tagged(name, tags)
    }
}

#[test]
fn tags_are_lowercased_and_only_kept_once() {
    let normalized = tagged(
        "Stockholm",
        &[" Food ", "#hiking", "food", "  ", "Old   Town", "ÅKER", "#"],
    )
    .normalize()
    .unwrap();
    assert_eq!(normalized.tags, ["food", "hiking", "old town", "åker"]);
    let ten: Vec<String> = (0..10).map(|index| format!("tag {index}")).collect();
    let ten: Vec<&str> = ten.iter().map(String::as_str).collect();
    assert!(tagged("Stockholm", &ten).normalize().is_ok());
    assert!(
        tagged("Stockholm", &[&"å".repeat(30), "Food", "food"])
            .normalize()
            .is_ok()
    );
    assert_eq!(
        tagged("Stockholm", &[&"x".repeat(31)]).normalize(),
        Err(PlaceError::Invalid)
    );
    assert_eq!(
        tagged("Stockholm", &[&ten[..], &["one more"]].concat()).normalize(),
        Err(PlaceError::Invalid)
    );
}

#[test]
fn tags_are_kept_in_order_and_replaced_and_removed_with_their_place() {
    let database = Database::temporary();
    let places = Places::unkept(database.clone());
    let added = places
        .shown("erik", tagged("Stockholm", &["Hiking", "food"]))
        .unwrap();
    places.shown("erik", place("Untagged", None)).unwrap();
    let tags = |places: &Places| -> Vec<Vec<String>> {
        places
            .list("erik")
            .into_iter()
            .map(|place| place.details.tags)
            .collect()
    };
    assert_eq!(added.details.tags, ["hiking", "food"]);
    assert_eq!(
        tags(&places),
        [vec![], vec!["hiking".to_string(), "food".to_string()]]
    );
    places
        .update(
            "erik",
            &added.id,
            tagged_on("Stockholm", "2025-06-01", &["food", "boats"]),
        )
        .unwrap();
    assert_eq!(
        tags(&places),
        [vec!["food".to_string(), "boats".to_string()], vec![]]
    );
    assert_eq!(
        places.update("other", &added.id, tagged("Stockholm", &["stolen"])),
        Err(PlaceError::Unknown)
    );
    assert_eq!(places.list("erik")[0].details.tags, ["food", "boats"]);
    places.remove("erik", &added.id).unwrap();
    let left: u32 = database
        .lock()
        .query_row("SELECT count(*) FROM place_tags", [], |row| row.get(0))
        .unwrap();
    assert_eq!(left, 0);
}

#[test]
fn a_tile_only_has_the_places_with_the_tag_asked_for() {
    let places = Places::unkept(Database::temporary());
    places
        .shown("erik", tagged("Stockholm", &["food", "boats"]))
        .unwrap();
    places.shown("anna", tagged("Solna", &["food"])).unwrap();
    places.shown("anna", place("Untagged", None)).unwrap();
    places
        .shown(
            "erik",
            NewPlace {
                tags: vec!["boats".to_string()],
                ..at("Sydney", -33.87, 151.21)
            },
        )
        .unwrap();
    let named = |z: u8, x: u32, y: u32, tags: &str| -> Vec<String> {
        let tags: Vec<String> = tags.split(',').map(str::to_string).collect();
        let mut names: Vec<String> = places
            .tile((z, x, y), &tags, &Days::default(), false)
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
    };
    assert_eq!(names(&places, 0, 0, 0), ["3", "Sydney"]);
    assert_eq!(named(0, 0, 0, "food"), ["2"]);
    assert_eq!(named(0, 0, 0, " #Boats "), ["Stockholm", "Sydney"]);
    assert!(named(0, 0, 0, "trains").is_empty());
    assert_eq!(named(0, 0, 0, " "), ["3", "Sydney"]);
    assert_eq!(named(0, 0, 0, "food,boats"), ["Stockholm"]);
    assert_eq!(named(0, 0, 0, "Boats, ,#food,boats"), ["Stockholm"]);
    assert!(named(0, 0, 0, "food,boats,trains").is_empty());
    assert_eq!(
        named(0, 0, 0, "boats,boats,boats,boats,boats,boats"),
        ["Stockholm", "Sydney"]
    );
    let (x, y) = tile_of(59.33, 18.07, 18);
    assert_eq!(named(18, x, y, "boats"), ["Stockholm"]);
    let tile = places
        .tile((1, 1, 0), &["boats".to_string()], &Days::default(), false)
        .unwrap();
    let latest: Vec<String> = places
        .latest(
            tile_view((1, 1, 0)),
            &["boats".to_string()],
            &Days::default(),
            false,
            false,
        )
        .latest
        .iter()
        .map(|pin| pin.name.clone())
        .collect();
    assert_eq!(latest, ["Stockholm"]);
    let counts: Vec<(&str, u32)> = tile
        .tags
        .iter()
        .map(|tag| (tag.tag.as_str(), tag.count))
        .collect();
    assert_eq!(counts, [("food", 2), ("boats", 1)]);
    let world = places
        .tile((0, 0, 0), &[], &Days::default(), false)
        .unwrap();
    assert_eq!(world.tags[0].count + world.tags[1].count, 4);
}

#[test]
fn a_place_needs_every_tag_asked_for_but_only_one_of_the_countries() {
    let places = Places::unkept(Database::temporary());
    places
        .shown("erik", tagged("Stockholm", &["sweden", "food"]))
        .unwrap();
    places
        .shown(
            "anna",
            NewPlace {
                tags: vec!["norway".to_string(), "food".to_string()],
                ..at("Oslo", 59.91, 10.75)
            },
        )
        .unwrap();
    places
        .shown(
            "anna",
            NewPlace {
                tags: vec!["finland".to_string()],
                ..at("Helsinki", 60.17, 24.94)
            },
        )
        .unwrap();
    let named = |picked: &[&str]| -> (Vec<String>, Vec<String>) {
        let tags: Vec<String> = picked.iter().map(|tag| tag.to_string()).collect();
        let mut tiled = Vec::new();
        for (latitude, longitude) in [(59.33, 18.07), (59.91, 10.75), (60.17, 24.94)] {
            let (x, y) = tile_of(latitude, longitude, 18);
            for entry in &places
                .tile((18, x, y), &tags, &Days::default(), false)
                .unwrap()
                .places
            {
                if let TileEntry::Place(pin) = entry {
                    tiled.push(pin.name.clone());
                }
            }
        }
        tiled.sort();
        let mut latest = latest_in(
            &places,
            view(-180.0, -85.0, 180.0, 85.0),
            picked,
            &Days::default(),
        );
        latest.sort();
        (tiled, latest)
    };
    for (tags, expected) in [
        (vec!["sweden", "norway"], vec!["Oslo", "Stockholm"]),
        (vec!["food", "sweden", "norway"], vec!["Oslo", "Stockholm"]),
        (vec!["finland", "food"], vec![]),
        (vec!["finland", "norway"], vec!["Helsinki", "Oslo"]),
        (vec!["food", "boats", "sweden"], vec![]),
    ] {
        let (tiled, latest) = named(&tags);
        assert_eq!(tiled, expected, "{tags:?}");
        assert_eq!(latest, expected, "{tags:?}");
    }
}

#[test]
fn a_tile_takes_the_places_of_all_its_countries_in_the_order_of_their_cells() {
    let places = Places::unkept(Database::temporary());
    let (norway, sweden) = ((59.3300, 18.0710), (59.3302, 18.0703));
    assert_eq!(
        tile_of(norway.0, norway.1, 18),
        tile_of(sweden.0, sweden.1, 18)
    );
    assert!(cell(sweden.0, sweden.1) < cell(norway.0, norway.1));
    places
        .shown_all(
            "anna",
            (0..100)
                .map(|index| NewPlace {
                    tags: vec!["norway".to_string()],
                    ..at(&format!("Oslo {index}"), norway.0, norway.1)
                })
                .collect(),
        )
        .unwrap();
    places
        .shown(
            "erik",
            NewPlace {
                tags: vec!["sweden".to_string()],
                ..at("Stockholm", sweden.0, sweden.1)
            },
        )
        .unwrap();
    let (x, y) = tile_of(norway.0, norway.1, 18);
    let tags = ["norway".to_string(), "sweden".to_string()];
    let tile = places
        .tile((18, x, y), &tags, &Days::default(), false)
        .unwrap();
    assert_eq!(tile.places.len(), 100);
    assert!(
        tile.places
            .iter()
            .any(|entry| matches!(entry, TileEntry::Place(pin) if pin.name == "Stockholm"))
    );
}

#[test]
fn a_tile_names_its_20_most_used_tags() {
    let places = Places::unkept(Database::temporary());
    for index in 0..25 {
        places
            .shown("erik", tagged("Place", &[&format!("tag {index:02}")]))
            .unwrap();
    }
    places.shown("anna", tagged("Place", &["tag 24"])).unwrap();
    let tile = places
        .tile((0, 0, 0), &[], &Days::default(), false)
        .unwrap();
    assert_eq!(tile.tags.len(), 20);
    assert_eq!(
        (tile.tags[0].tag.as_str(), tile.tags[0].count),
        ("tag 24", 2)
    );
    assert_eq!(tile.tags[1].tag, "tag 00");
}

#[test]
fn only_filtered_tiles_with_places_are_kept() {
    let places = Places::new(Database::temporary());
    assert!(
        places
            .tile((0, 0, 0), &["food".to_string()], &Days::default(), false)
            .unwrap()
            .places
            .is_empty()
    );
    places
        .shown("erik", tagged("Stockholm", &["food"]))
        .unwrap();
    assert_eq!(
        places
            .tile((0, 0, 0), &["food".to_string()], &Days::default(), false)
            .unwrap()
            .places
            .len(),
        1
    );
    places.shown("anna", tagged("Solna", &["food"])).unwrap();
    assert_eq!(
        places
            .tile((0, 0, 0), &["Food".to_string()], &Days::default(), false)
            .unwrap()
            .places
            .len(),
        1
    );
    let both = ["boats".to_string(), "food".to_string()];
    let swapped = ["Food".to_string(), "boats".to_string()];
    places
        .shown("erik", tagged("Stockholm", &["food", "boats"]))
        .unwrap();
    assert_eq!(
        places
            .tile((0, 0, 0), &both, &Days::default(), false)
            .unwrap()
            .places
            .len(),
        1
    );
    places
        .shown("anna", tagged("Solna", &["food", "boats"]))
        .unwrap();
    assert_eq!(
        places
            .tile((0, 0, 0), &swapped, &Days::default(), false)
            .unwrap()
            .places
            .len(),
        1
    );
    assert_eq!(places.tiles.lock().unwrap().len(), 2);
    let six: Vec<String> = (0..6).map(|index| format!("tag {index}")).collect();
    places
        .shown(
            "erik",
            tagged("Five", &["tag 0", "tag 1", "tag 2", "tag 3", "tag 4"]),
        )
        .unwrap();
    assert_eq!(
        places
            .tile((0, 0, 0), &six, &Days::default(), false)
            .unwrap()
            .places
            .len(),
        1
    );
}

#[test]
fn tags_are_found_by_how_they_start_most_used_first() {
    let places = Places::new(Database::temporary());
    places
        .shown("erik", tagged("Stockholm", &["food", "fjords", "åker"]))
        .unwrap();
    places
        .shown("anna", tagged("Solna", &["food", "football", "old town"]))
        .unwrap();
    let found = |prefix: &str| -> Vec<(String, u32)> {
        places
            .tags(prefix)
            .into_iter()
            .map(|tag| (tag.tag, tag.count))
            .collect()
    };
    let tag = |tag: &str, count: u32| (tag.to_string(), count);
    assert_eq!(
        found("f"),
        [tag("food", 2), tag("fjords", 1), tag("football", 1)]
    );
    assert_eq!(found(" #FOO "), [tag("food", 2), tag("football", 1)]);
    assert_eq!(found("Å"), [tag("åker", 1)]);
    assert_eq!(found("old t"), [tag("old town", 1)]);
    assert!(found("town").is_empty());
    assert!(found("food%").is_empty());
    assert_eq!(found("").len(), 5);
    assert_eq!(found("")[0], tag("food", 2));
    for index in 0..25 {
        places
            .shown("many", tagged("Place", &[&format!("trip {index:02}")]))
            .unwrap();
    }
    assert_eq!(found("trip").len(), 20);
    let stockholm = places.list("erik").remove(0);
    places
        .update(
            "erik",
            &stockholm.id,
            tagged_on("Stockholm", "2025-06-01", &["football"]),
        )
        .unwrap();
    assert_eq!(found("f"), [tag("football", 2), tag("food", 1)]);
    places.remove("erik", &stockholm.id).unwrap();
    assert_eq!(found("f"), [tag("food", 1), tag("football", 1)]);
}

fn days(from: Option<&str>, to: Option<&str>) -> Days {
    Days {
        from: from.map(str::to_string),
        to: to.map(str::to_string),
        after: None,
    }
}

fn after(day: &str) -> Days {
    Days {
        after: Some(day.to_string()),
        ..Days::default()
    }
}

fn in_days(places: &Places, from: Option<&str>, to: Option<&str>) -> (Vec<String>, Vec<String>) {
    let tile = places.tile((1, 1, 0), &[], &days(from, to), false).unwrap();
    let mut pins: Vec<String> = tile
        .places
        .iter()
        .map(|entry| match entry {
            TileEntry::Place(pin) => pin.name.clone(),
            TileEntry::Cluster { count, .. } => count.to_string(),
        })
        .collect();
    pins.sort();
    (
        pins,
        places
            .latest(tile_view((1, 1, 0)), &[], &days(from, to), false, false)
            .latest
            .iter()
            .map(|pin| pin.name.clone())
            .collect(),
    )
}

#[test]
fn a_tile_only_has_the_places_of_the_days_asked_for() {
    let places = Places::unkept(Database::temporary());
    places.shown("erik", place("Undated", None)).unwrap();
    places
        .shown("erik", place("Old", Some("2020-05-01")))
        .unwrap();
    places
        .shown("anna", between("Trip", Some("2025-01-15"), "2025-01-20"))
        .unwrap();
    places
        .shown("anna", place("Later", Some("2031-03-01")))
        .unwrap();
    places
        .shown("erik", place("Soon", Some("2031-02-01")))
        .unwrap();
    assert_eq!(
        in_days(&places, None, None),
        (
            vec!["5".to_string()],
            vec!["Later", "Soon", "Trip", "Old", "Undated"]
                .into_iter()
                .map(str::to_string)
                .collect()
        )
    );
    let latest = |from, to| in_days(&places, from, to).1;
    assert_eq!(in_days(&places, None, Some("2025-01-17")).0, ["3"]);
    assert_eq!(latest(None, Some("2025-01-17")), ["Trip", "Old", "Undated"]);
    assert_eq!(latest(None, Some("2025-01-14")), ["Old", "Undated"]);
    assert_eq!(latest(None, Some("2025-01-15")), ["Trip", "Old", "Undated"]);
    assert_eq!(in_days(&places, Some("2025-01-21"), None).0, ["2"]);
    assert_eq!(latest(Some("2025-01-21"), None), ["Later", "Soon"]);
    assert_eq!(latest(Some("2025-01-20"), None), ["Later", "Soon", "Trip"]);
    let planned = |day: &str| -> Vec<String> {
        let tile = places.latest(tile_view((1, 1, 0)), &[], &after(day), false, false);
        tile.latest.iter().map(|pin| pin.name.clone()).collect()
    };
    assert_eq!(planned("2025-01-14"), ["Trip", "Soon", "Later"]);
    assert_eq!(planned("2025-01-15"), ["Soon", "Later"]);
    assert_eq!(planned("2031-02-01"), ["Later"]);
    assert!(planned("2031-03-01").is_empty());
    assert_eq!(
        places
            .tile((1, 1, 0), &[], &after("2025-01-15"), false)
            .unwrap()
            .places
            .len(),
        1
    );
    assert_eq!(
        in_days(&places, Some("2025-01-18"), Some("2031-02-01")),
        (
            vec!["2".to_string()],
            vec!["Soon".to_string(), "Trip".to_string()]
        )
    );
    assert_eq!(latest(Some("2020-05-01"), Some("2020-05-01")), ["Old"]);
    assert!(latest(Some("2031-03-02"), None).is_empty());
    assert!(latest(Some("2025-01-01"), Some("2024-01-01")).is_empty());
}

#[test]
fn a_tiles_limits_only_count_the_places_of_the_days_asked_for() {
    let places = Places::unkept(Database::temporary());
    for index in 0..120 {
        places
            .shown(
                "many",
                place(&format!("Planned {index}"), Some("2031-01-01")),
            )
            .unwrap();
    }
    places
        .shown("erik", place("Visited", Some("2020-05-01")))
        .unwrap();
    assert_eq!(
        in_days(&places, None, Some("2026-01-01")),
        (vec!["Visited".to_string()], vec!["Visited".to_string()])
    );
    let (x, y) = tile_of(59.33, 18.07, 18);
    let tile = places
        .tile((18, x, y), &[], &days(None, Some("2026-01-01")), false)
        .unwrap();
    assert_eq!(tile.places.len(), 1);
    let planned = places.latest(
        tile_view((1, 1, 0)),
        &[],
        &after("2026-01-01"),
        false,
        false,
    );
    assert_eq!(planned.latest.len(), 50);
    assert_eq!(planned.latest[0].name, "Planned 0");
}

#[test]
fn a_tiles_tags_are_those_of_the_days_asked_for() {
    let places = Places::unkept(Database::temporary());
    places
        .shown(
            "erik",
            NewPlace {
                date: Some("2020-05-01".to_string()),
                ..tagged("Old", &["food", "boats"])
            },
        )
        .unwrap();
    places
        .shown(
            "erik",
            NewPlace {
                date: Some("2031-02-01".to_string()),
                ..tagged("Soon", &["food", "trains"])
            },
        )
        .unwrap();
    let tags = |from, to, tags: &[String]| -> Vec<(String, u32)> {
        places
            .tile((0, 0, 0), tags, &days(from, to), false)
            .unwrap()
            .tags
            .iter()
            .map(|tag| (tag.tag.clone(), tag.count))
            .collect()
    };
    let counted = |counts: &[(&str, u32)]| -> Vec<(String, u32)> {
        counts
            .iter()
            .map(|(tag, count)| (tag.to_string(), *count))
            .collect()
    };
    assert_eq!(
        tags(None, None, &[]),
        counted(&[("food", 2), ("boats", 1), ("trains", 1)])
    );
    assert_eq!(
        tags(None, Some("2026-01-01"), &[]),
        counted(&[("boats", 1), ("food", 1)])
    );
    assert_eq!(
        tags(Some("2026-01-02"), None, &[]),
        counted(&[("food", 1), ("trains", 1)])
    );
    let food = ["food".to_string()];
    let tile = places
        .tile((0, 0, 0), &food, &days(Some("2026-01-02"), None), false)
        .unwrap();
    let latest: Vec<String> = places
        .latest(
            tile_view((0, 0, 0)),
            &food,
            &days(Some("2026-01-02"), None),
            false,
            false,
        )
        .latest
        .iter()
        .map(|pin| pin.name.clone())
        .collect();
    assert_eq!(latest, ["Soon"]);
    assert_eq!(tile.places.len(), 1);
    let boats = ["boats".to_string()];
    assert!(
        places
            .tile((0, 0, 0), &boats, &days(Some("2026-01-02"), None), false)
            .unwrap()
            .places
            .is_empty()
    );
}

#[test]
fn tiles_of_different_days_are_kept_apart() {
    let places = Places::new(Database::temporary());
    places
        .shown("erik", place("Old", Some("2020-05-01")))
        .unwrap();
    places
        .shown("erik", place("Soon", Some("2031-02-01")))
        .unwrap();
    assert_eq!(in_days(&places, None, Some("2026-01-01")).0, ["Old"]);
    let planned = |places: &Places| -> Vec<String> {
        let tile = places
            .tile((1, 1, 0), &[], &after("2026-01-01"), false)
            .unwrap();
        tile.places
            .iter()
            .map(|entry| match entry {
                TileEntry::Place(pin) => pin.name.clone(),
                TileEntry::Cluster { count, .. } => count.to_string(),
            })
            .collect()
    };
    assert_eq!(planned(&places), ["Soon"]);
    assert_eq!(in_days(&places, None, None).0, ["2"]);
    assert_eq!(in_days(&places, Some("2026-01-02"), None).0, ["Soon"]);
    assert_eq!(
        in_days(&places, Some("2020-01-01"), Some("2026-01-01")).0,
        ["Old"]
    );
    places
        .shown("erik", place("Sooner", Some("2030-02-01")))
        .unwrap();
    places
        .shown("erik", place("Newer", Some("2021-05-01")))
        .unwrap();
    assert_eq!(planned(&places), ["Soon"]);
    assert_eq!(in_days(&places, None, None).0, ["2"]);
    assert_eq!(in_days(&places, Some("2026-01-02"), None).0, ["2"]);
    assert_eq!(
        in_days(&places, Some("2020-01-01"), Some("2026-01-01")).0,
        ["2"]
    );
    places
        .shown("erik", place("Older", Some("2019-05-01")))
        .unwrap();
    assert_eq!(in_days(&places, None, Some("2026-01-01")).0, ["Old"]);
    assert!(in_days(&places, None, Some("1950-01-01")).0.is_empty());
    places
        .shown("erik", place("Oldest", Some("1949-05-01")))
        .unwrap();
    assert_eq!(in_days(&places, None, Some("1950-01-01")).0, ["Oldest"]);
}

fn travelers(
    places: &Places,
    tags: &[String],
    days: &Days,
    verified: bool,
    updated: bool,
) -> Vec<Traveler> {
    places
        .latest(tile_view((1, 1, 0)), tags, days, verified, updated)
        .travelers
        .clone()
}

fn traveler_pages(travelers: &[Traveler]) -> Vec<&str> {
    travelers
        .iter()
        .map(|traveler| traveler.page.as_str())
        .collect()
}

#[test]
fn a_tiles_travelers_are_the_streamers_with_places_in_it() {
    let places = Places::unkept(Database::temporary());
    let stockholm = places
        .shown(
            "erik",
            NewPlace {
                tags: vec!["food".to_string()],
                ..place("Stockholm", Some("2020-05-01"))
            },
        )
        .unwrap();
    let solna = places
        .shown(
            "erik",
            NewPlace {
                latitude: 59.36,
                longitude: 18.0,
                ..place("Solna", Some("2024-01-01"))
            },
        )
        .unwrap();
    let oslo = places
        .shown(
            "anna",
            NewPlace {
                latitude: 59.91,
                longitude: 10.75,
                ..place("Oslo", Some("2022-01-01"))
            },
        )
        .unwrap();
    places.shown("bo", at("Sydney", -33.87, 151.21)).unwrap();
    set_updated(&places, &stockholm.id, 300);
    set_updated(&places, &solna.id, 100);
    set_updated(&places, &oslo.id, 500);
    let by_date = travelers(&places, &[], &Days::default(), false, false);
    assert_eq!(
        by_date[0],
        Traveler {
            page: "erik".to_string(),
            count: 2,
            more: false,
            updated_at: 300,
            date: Some("2024-01-01".to_string()),
            south: 59.33,
            west: 18.0,
            north: 59.36,
            east: 18.07,
        }
    );
    assert_eq!(traveler_pages(&by_date), ["erik", "anna"]);
    assert_eq!(
        traveler_pages(&travelers(&places, &[], &Days::default(), false, true)),
        ["anna", "erik"]
    );
    let food = travelers(
        &places,
        &["food".to_string()],
        &Days::default(),
        false,
        false,
    );
    assert_eq!(traveler_pages(&food), ["erik"]);
    assert_eq!(food[0].count, 1);
    places
        .database
        .lock()
        .execute("UPDATE places SET verified = 1 WHERE page = 'anna'", [])
        .unwrap();
    assert_eq!(
        traveler_pages(&travelers(&places, &[], &Days::default(), true, false)),
        ["anna"]
    );
    places
        .shown("anna", place("Later", Some("2031-03-01")))
        .unwrap();
    places
        .shown("erik", place("Soon", Some("2031-02-01")))
        .unwrap();
    places
        .shown("erik", place("Last", Some("2031-04-01")))
        .unwrap();
    let planned = travelers(&places, &[], &after("2025-01-01"), false, false);
    assert_eq!(traveler_pages(&planned), ["erik", "anna"]);
    assert_eq!(planned[0].date.as_deref(), Some("2031-02-01"));
    assert_eq!(planned[0].count, 2);
}

#[test]
fn travelers_say_when_they_may_have_more_places_than_counted() {
    let places = Places::unkept(Database::temporary());
    for index in 0..150 {
        places
            .shown("erik", place(&format!("Place {index}"), None))
            .unwrap();
    }
    places.shown("bo", at("Tokyo", 35.68, 139.69)).unwrap();
    let counted = |page: &str| {
        travelers(&places, &[], &Days::default(), false, false)
            .into_iter()
            .find(|traveler| traveler.page == page)
            .map(|traveler| (traveler.count, traveler.more))
            .unwrap()
    };
    assert_eq!(counted("erik"), (150, false));
    assert_eq!(counted("bo"), (1, false));
    for page in ["anna", "cecilia"] {
        for index in 0..450 {
            places
                .shown(page, place(&format!("Place {index}"), None))
                .unwrap();
        }
    }
    let (count, more) = counted("erik");
    assert!(more);
    assert!(count <= 150);
}

#[test]
fn a_tile_has_at_most_50_travelers() {
    let places = Places::unkept(Database::temporary());
    for index in 0..60 {
        places
            .shown(
                &format!("page{index:02}"),
                at("Place", 10.0 + index as f64, 20.0),
            )
            .unwrap();
    }
    assert_eq!(
        travelers(&places, &[], &Days::default(), false, false).len(),
        50
    );
}

fn tag_names(places: &Places) -> Vec<String> {
    places.tags("").into_iter().map(|tag| tag.tag).collect()
}

#[test]
fn a_place_is_private_until_it_is_published() {
    let places = Places::unkept(Database::temporary());
    let added = places
        .add("page", tagged_on("Stockholm", "2025-06-01", &["food"]))
        .unwrap();
    assert!(!added.public);
    let imported = places
        .add_all(
            "page",
            vec![tagged_on("Oslo", "2025-06-01", &["fjord"])],
            false,
        )
        .unwrap();
    assert!(!imported[0].public);
    assert_eq!(places.list_json("page", false), r#"{"places":[]}"#);
    assert_eq!(places.list("page").len(), 2);
    assert!(!places.any("page"));
    assert_eq!(names(&places, 0, 0, 0), Vec::<String>::new());
    assert_eq!(tag_names(&places), Vec::<String>::new());
    set_updated(&places, &added.id, 5);
    let ids = [added.id.clone(), "gone".to_string()];
    assert_eq!(
        places.publish("other", &ids, true),
        Ok(Published {
            changed: 0,
            undated: 0
        })
    );
    assert!(!places.any("page"));
    assert_eq!(
        places.publish("page", &ids, true),
        Ok(Published {
            changed: 1,
            undated: 0
        })
    );
    assert_eq!(
        places.publish("page", &ids, true),
        Ok(Published {
            changed: 0,
            undated: 0
        })
    );
    assert!(updated_at(&places, &added.id) > 5);
    assert!(places.any("page"));
    assert_eq!(names(&places, 0, 0, 0), ["Stockholm"]);
    assert_eq!(tag_names(&places), ["food"]);
    let listed = places.list("page");
    assert_eq!(
        listed
            .iter()
            .map(|place| (place.details.name.as_str(), place.public))
            .collect::<Vec<_>>(),
        [("Oslo", false), ("Stockholm", true)]
    );
    assert!(places.list_json("page", false).contains("Stockholm"));
    assert!(!places.list_json("page", false).contains("Oslo"));
    assert!(!places.list_json("page", false).contains("public"));
}

#[test]
fn places_imported_as_published_are_on_the_maps_at_once() {
    let places = Places::unkept(Database::temporary());
    let imported = places
        .add_all(
            "page",
            vec![
                tagged_on("Stockholm", "2025-06-01", &["food"]),
                tagged_on("Oslo", "2025-06-01", &["fjord"]),
            ],
            true,
        )
        .unwrap();
    assert!(imported[0].public);
    assert!(imported[1].public);
    assert!(places.any("page"));
    assert_eq!(names(&places, 0, 0, 0), ["2"]);
    assert_eq!(tag_names(&places), ["fjord", "food"]);
    assert!(places.list_json("page", false).contains("Oslo"));
}

#[test]
fn an_unpublished_place_leaves_the_maps_and_keeps_when_it_was_updated() {
    let places = Places::unkept(Database::temporary());
    let added = places
        .shown("page", tagged_on("Stockholm", "2025-06-01", &["food"]))
        .unwrap();
    set_updated(&places, &added.id, 5);
    let ids = [added.id.clone()];
    assert_eq!(
        places.publish("page", &ids, false),
        Ok(Published {
            changed: 1,
            undated: 0
        })
    );
    assert_eq!(updated_at(&places, &added.id), 5);
    assert!(!places.any("page"));
    assert_eq!(names(&places, 0, 0, 0), Vec::<String>::new());
    assert_eq!(tag_names(&places), Vec::<String>::new());
    assert_eq!(places.list("page").len(), 1);
}

#[test]
fn a_saved_place_stays_private_or_public() {
    let places = Places::unkept(Database::temporary());
    let private = places
        .add("page", tagged_on("Stockholm", "2025-06-01", &["food"]))
        .unwrap();
    let updated = places
        .update(
            "page",
            &private.id,
            tagged_on("Solna", "2025-06-01", &["park"]),
        )
        .unwrap();
    assert!(!updated.public);
    assert_eq!(names(&places, 0, 0, 0), Vec::<String>::new());
    assert_eq!(tag_names(&places), Vec::<String>::new());
    assert_eq!(
        places.publish("page", std::slice::from_ref(&private.id), true),
        Ok(Published {
            changed: 1,
            undated: 0
        })
    );
    let updated = places
        .update(
            "page",
            &private.id,
            tagged_on("Sundbyberg", "2025-06-01", &["cafe"]),
        )
        .unwrap();
    assert!(updated.public);
    assert_eq!(names(&places, 0, 0, 0), ["Sundbyberg"]);
    assert_eq!(tag_names(&places), ["cafe"]);
    places.remove("page", &private.id).unwrap();
    assert_eq!(tag_names(&places), Vec::<String>::new());
}

#[test]
fn only_places_with_a_date_are_published() {
    let places = Places::unkept(Database::temporary());
    let dated = places
        .add("page", place("Dated", Some("2025-06-01")))
        .unwrap();
    let undated = places.add("page", place("Undated", None)).unwrap();
    let ids = [undated.id.clone(), dated.id.clone()];
    assert_eq!(
        places.publish("page", &ids, true),
        Ok(Published {
            changed: 1,
            undated: 1
        })
    );
    assert_eq!(names(&places, 0, 0, 0), ["Dated"]);
    assert_eq!(
        places.publish("page", &ids, false),
        Ok(Published {
            changed: 1,
            undated: 0
        })
    );
}

#[test]
fn a_published_place_can_not_be_saved_without_a_date() {
    let places = Places::unkept(Database::temporary());
    let undated = places.shown("page", place("Undated", None)).unwrap();
    assert!(places.any("page"));
    assert_eq!(
        places.update("page", &undated.id, place("Still undated", None)),
        Err(PlaceError::Undated)
    );
    let dated = places
        .update("page", &undated.id, place("Dated", Some("2025-06-01")))
        .unwrap();
    assert!(dated.public);
    let private = places.add("page", place("Private", None)).unwrap();
    assert!(
        places
            .update("page", &private.id, place("Private", None))
            .is_ok()
    );
}

#[test]
fn an_undated_place_imported_as_published_is_added_private() {
    let places = Places::unkept(Database::temporary());
    let imported = places
        .add_all(
            "page",
            vec![
                place("Undated", None),
                tagged_on("Dated", "2025-06-01", &["food"]),
            ],
            true,
        )
        .unwrap();
    assert!(!imported[0].public);
    assert!(imported[1].public);
    assert_eq!(names(&places, 0, 0, 0), ["Dated"]);
}

#[test]
fn private_places_count_towards_the_500() {
    let places = Places::new(Database::temporary());
    places
        .add_all(
            "page",
            (0..500).map(|_| place("Home", None)).collect(),
            false,
        )
        .unwrap();
    assert_eq!(
        places.add("page", place("More", None)),
        Err(PlaceError::Full(500))
    );
}

fn view(west: f64, south: f64, east: f64, north: f64) -> View {
    View::new(west, south, east, north).unwrap()
}

fn latest_in(places: &Places, view: View, tags: &[&str], days: &Days) -> Vec<String> {
    let tags: Vec<String> = tags.iter().map(|tag| tag.to_string()).collect();
    places
        .latest(view, &tags, days, false, false)
        .latest
        .iter()
        .map(|pin| pin.name.clone())
        .collect()
}

#[test]
fn a_view_is_inside_the_world() {
    assert!(View::new(-180.0, -90.0, 180.0, 90.0).is_some());
    assert!(View::new(170.0, 0.0, -170.0, 10.0).is_some());
    assert!(View::new(0.0, 10.0, 1.0, 0.0).is_none());
    assert!(View::new(-181.0, 0.0, 1.0, 1.0).is_none());
    assert!(View::new(0.0, 0.0, 1.0, 91.0).is_none());
    assert!(View::new(f64::NAN, 0.0, 1.0, 1.0).is_none());
}

#[test]
fn a_view_is_a_few_ranges_of_cells() {
    for view in [
        view(3.5, 51.5, 5.5, 52.5),
        view(-10.0, 35.0, 30.0, 60.0),
        view(170.0, -20.0, -170.0, 10.0),
        view(-180.0, -85.0, 180.0, 85.0),
        view(4.4777, 51.9225, 4.4777, 51.9225),
    ] {
        let ranges = view.ranges();
        assert!(
            !ranges.is_empty() && ranges.len() <= 40,
            "{view:?} {ranges:?}"
        );
        assert!(ranges.windows(2).all(|pair| pair[0][1] < pair[1][0]));
        for (latitude, longitude) in [(view.south, view.west), (view.north, view.east)] {
            let at = cell(latitude, longitude);
            assert!(ranges.iter().any(|range| range[0] <= at && at < range[1]));
        }
    }
}

#[test]
fn a_view_has_its_own_latest_places_when_its_tile_has_newer_elsewhere() {
    let places = Places::unkept(Database::temporary());
    places
        .shown(
            "erik",
            NewPlace {
                date: Some("2024-05-30".to_string()),
                ..at("Rotterdam", 51.92, 4.48)
            },
        )
        .unwrap();
    for index in 0..60 {
        places
            .shown(
                "anna",
                NewPlace {
                    date: Some("2025-06-01".to_string()),
                    ..at(&format!("Hamburg {index}"), 53.55, 9.99)
                },
            )
            .unwrap();
    }
    let netherlands = view(3.0, 50.5, 7.0, 53.5);
    assert_eq!(
        latest_in(&places, netherlands, &[], &Days::default()),
        ["Rotterdam"]
    );
    let latest = places.latest(netherlands, &[], &Days::default(), false, false);
    let travelers: Vec<(&str, u32)> = latest
        .travelers
        .iter()
        .map(|traveler| (traveler.page.as_str(), traveler.count))
        .collect();
    assert_eq!(travelers, [("erik", 1)]);
    let both = view(3.0, 50.5, 11.0, 54.0);
    let found = latest_in(&places, both, &[], &Days::default());
    assert_eq!(found.len(), 50);
    assert!(!found.contains(&"Rotterdam".to_string()));
}

#[test]
fn a_view_across_the_date_line_has_both_sides() {
    let places = Places::unkept(Database::temporary());
    places.shown("erik", at("Fiji", -17.7, 178.0)).unwrap();
    places.shown("erik", at("Samoa", -13.8, -172.0)).unwrap();
    places.shown("erik", at("Sydney", -33.87, 151.21)).unwrap();
    let mut found = latest_in(
        &places,
        view(170.0, -25.0, -170.0, -10.0),
        &[],
        &Days::default(),
    );
    found.sort();
    assert_eq!(found, ["Fiji", "Samoa"]);
}

#[test]
fn a_views_latest_places_follow_the_filters() {
    let places = Places::unkept(Database::temporary());
    places
        .shown(
            "erik",
            NewPlace {
                date: Some("2025-01-10".to_string()),
                ..tagged("Stockholm", &["food"])
            },
        )
        .unwrap();
    places
        .shown(
            "anna",
            NewPlace {
                date: Some("2025-02-10".to_string()),
                ..place("Solna", None)
            },
        )
        .unwrap();
    places
        .shown(
            "anna",
            NewPlace {
                tags: vec!["food".to_string()],
                ..at("Oslo", 59.91, 10.75)
            },
        )
        .unwrap();
    let sweden = view(17.0, 59.0, 19.0, 60.0);
    assert_eq!(
        latest_in(&places, sweden, &[], &Days::default()),
        ["Solna", "Stockholm"]
    );
    assert_eq!(
        latest_in(&places, sweden, &["food"], &Days::default()),
        ["Stockholm"]
    );
    assert_eq!(
        latest_in(&places, sweden, &[], &days(None, Some("2025-01-31"))),
        ["Stockholm"]
    );
    assert_eq!(
        latest_in(&places, sweden, &[], &after("2025-01-31")),
        ["Solna"]
    );
    places
        .database
        .lock()
        .execute("UPDATE places SET verified = 1 WHERE page = 'anna'", [])
        .unwrap();
    let verified: Vec<String> = places
        .latest(sweden, &[], &Days::default(), true, false)
        .latest
        .iter()
        .map(|pin| pin.name.clone())
        .collect();
    assert_eq!(verified, ["Solna"]);
}

#[test]
fn a_views_latest_places_are_never_kept() {
    let places = Places::new(Database::temporary());
    let sweden = view(17.0, 59.0, 19.0, 60.0);
    places.shown("erik", place("Stockholm", None)).unwrap();
    assert_eq!(
        latest_in(&places, sweden, &[], &Days::default()),
        ["Stockholm"]
    );
    places.shown("erik", place("Solna", None)).unwrap();
    assert_eq!(
        latest_in(&places, sweden, &[], &Days::default()),
        ["Solna", "Stockholm"]
    );
}

fn tile_view((z, x, y): (u8, u32, u32)) -> View {
    let size = f64::from(1u32 << z);
    let latitude = |row: u32| {
        (PI * (1.0 - 2.0 * f64::from(row) / size))
            .sinh()
            .atan()
            .to_degrees()
    };
    let longitude = |column: u32| f64::from(column) / size * 360.0 - 180.0;
    View::new(longitude(x), latitude(y + 1), longitude(x + 1), latitude(y)).unwrap()
}

#[test]
fn a_views_countries_are_the_country_tags_of_the_places_its_travelers_count() {
    let places = Places::unkept(Database::temporary());
    let stockholm = places
        .shown(
            "erik",
            tagged_on("Stockholm", "2020-05-01", &["Sweden", "food"]),
        )
        .unwrap();
    let solna = places
        .shown(
            "anna",
            NewPlace {
                latitude: 59.36,
                longitude: 18.0,
                ..tagged_on("Solna", "2024-01-01", &["sweden"])
            },
        )
        .unwrap();
    let oslo = places
        .shown(
            "anna",
            NewPlace {
                latitude: 59.91,
                longitude: 10.75,
                ..tagged_on("Oslo", "2022-01-01", &["norway"])
            },
        )
        .unwrap();
    places
        .add("bo", tagged_on("Private", "2023-01-01", &["finland"]))
        .unwrap();
    places
        .shown(
            "bo",
            NewPlace {
                latitude: -33.87,
                longitude: 151.21,
                ..tagged_on("Sydney", "2023-01-01", &["australia"])
            },
        )
        .unwrap();
    set_updated(&places, &stockholm.id, 300);
    set_updated(&places, &solna.id, 100);
    set_updated(&places, &oslo.id, 500);
    let countries = |tags: &[&str], days: &Days, updated: bool| -> Vec<Country> {
        let tags: Vec<String> = tags.iter().map(|tag| tag.to_string()).collect();
        places
            .latest(tile_view((1, 1, 0)), &tags, days, false, updated)
            .countries
    };
    let tags = |countries: &[Country]| -> Vec<String> {
        countries
            .iter()
            .map(|country| country.tag.clone())
            .collect()
    };
    let by_date = countries(&[], &Days::default(), false);
    assert_eq!(
        by_date[0],
        Country {
            tag: "sweden".to_string(),
            streamers: 2,
            count: 2,
            more: false,
            updated_at: 300,
            date: Some("2024-01-01".to_string()),
            south: 59.33,
            west: 18.0,
            north: 59.36,
            east: 18.07,
        }
    );
    assert_eq!(tags(&by_date), ["sweden", "norway"]);
    assert_eq!(
        tags(&countries(&[], &Days::default(), true)),
        ["norway", "sweden"]
    );
    let food = countries(&["food"], &Days::default(), false);
    assert_eq!(tags(&food), ["sweden"]);
    assert_eq!((food[0].count, food[0].streamers), (1, 1));
    assert_eq!(
        tags(&countries(&[], &days(None, Some("2021-01-01")), false)),
        ["sweden"]
    );
}

#[test]
fn the_visited_countries_are_those_of_every_published_place_matching_the_filters() {
    let places = Places::unkept(Database::temporary());
    places
        .shown(
            "erik",
            tagged_on("Stockholm", "2020-01-01", &["sweden", "food"]),
        )
        .unwrap();
    places
        .shown(
            "anna",
            NewPlace {
                latitude: 59.91,
                longitude: 10.75,
                ..tagged_on("Oslo", "2024-01-01", &["norway"])
            },
        )
        .unwrap();
    places
        .shown(
            "anna",
            NewPlace {
                latitude: -33.87,
                longitude: 151.21,
                ..tagged_on("Sydney", "2022-01-01", &["australia", "food"])
            },
        )
        .unwrap();
    places
        .add("bo", tagged_on("Private", "2023-01-01", &["finland"]))
        .unwrap();
    let visited = |tags: &[&str], days: &Days| -> Vec<String> {
        let tags: Vec<String> = tags.iter().map(|tag| tag.to_string()).collect();
        let mut found = places.visited(&tags, days, false);
        found.sort();
        found
    };
    assert_eq!(
        visited(&[], &Days::default()),
        ["australia", "norway", "sweden"]
    );
    assert_eq!(
        visited(&["food"], &Days::default()),
        ["australia", "sweden"]
    );
    assert_eq!(
        visited(&["norway", "sweden"], &Days::default()),
        ["norway", "sweden"]
    );
    assert_eq!(
        visited(&[], &days(None, Some("2022-06-01"))),
        ["australia", "sweden"]
    );
    assert_eq!(visited(&[], &after("2023-01-01")), ["norway"]);
    assert_eq!(visited(&["boats"], &Days::default()), Vec::<String>::new());
    assert_eq!(
        places.visited(&[], &Days::default(), true),
        Vec::<String>::new()
    );
}

fn summarized(places: &Places, page: &str) -> Vec<(String, Option<String>, Option<String>, bool)> {
    places
        .feed(page, 1_749_038_400, 0)
        .places
        .into_iter()
        .map(|place| (place.name, place.date, place.end_date, place.public))
        .collect()
}

fn summary(
    name: &str,
    date: Option<&str>,
    end_date: Option<&str>,
    public: bool,
) -> (String, Option<String>, Option<String>, bool) {
    (
        name.to_string(),
        date.map(str::to_string),
        end_date.map(str::to_string),
        public,
    )
}

#[test]
fn a_place_is_created_public_or_private() {
    let places = Places::unkept(Database::temporary());
    let visby = place("Visby", Some("2025-06-04"));
    assert!(places.create("page", visby, true).unwrap().public);
    assert!(
        !places
            .create("page", place("Someday", None), false)
            .unwrap()
            .public
    );
    assert_eq!(names(&places, 0, 0, 0), ["Visby"]);
    assert_eq!(
        summarized(&places, "page"),
        [
            summary("Visby", Some("2025-06-04"), None, true),
            summary("Someday", None, None, false),
        ]
    );
    assert_eq!(
        places.create("page", place("Undated", None), true),
        Err(PlaceError::Undated)
    );
    assert_eq!(
        places.create("page", place(" ", None), false),
        Err(PlaceError::Invalid)
    );
}

#[test]
fn an_edited_place_keeps_what_moblin_does_not_show() {
    let places = Places::unkept(Database::temporary());
    let added = places
        .add(
            "page",
            NewPlace {
                text: Some("Rainy".to_string()),
                picture: Some("https://example.com/a.webp".to_string()),
                links: vec![link("https://example.com/a")],
                spots: vec![spot(Some("Harbour"), 57.6, 18.3)],
                tags: vec!["sweden".to_string()],
                ..place("Visby", None)
            },
        )
        .unwrap();
    set_updated(&places, &added.id, 5);
    let edited = NewPlace {
        latitude: -33.87,
        longitude: 151.21,
        ..between(" Sydney ", Some("2025-06-04"), "2025-06-06")
    };
    places.edit("page", &added.id, edited, true).unwrap();
    let listed = places.list("page");
    assert!(listed[0].public);
    assert_eq!(
        listed[0].details,
        NewPlace {
            latitude: -33.87,
            longitude: 151.21,
            name: "Sydney".to_string(),
            date: Some("2025-06-04".to_string()),
            end_date: Some("2025-06-06".to_string()),
            ..added.details
        }
    );
    assert!(updated_at(&places, &added.id) > 5);
    assert_eq!(names(&places, 1, 1, 1), ["Sydney"]);
    assert_eq!(tag_names(&places), ["sweden"]);
    places
        .edit("page", &added.id, place("Sydney", None), false)
        .unwrap();
    assert!(names(&places, 0, 0, 0).is_empty());
    assert!(tag_names(&places).is_empty());
}

#[test]
fn only_a_page_s_own_place_is_edited_and_only_published_with_a_date() {
    let places = Places::new(Database::temporary());
    let added = places.add("page", place("Someday", None)).unwrap();
    let edit = |page, id, name, public| places.edit(page, id, place(name, None), public);
    assert_eq!(
        edit("other", &added.id, "Stolen", false),
        Err(PlaceError::Unknown)
    );
    assert_eq!(
        edit("page", "nothing", "Nothing", false),
        Err(PlaceError::Unknown)
    );
    assert_eq!(
        edit("page", &added.id, " ", false),
        Err(PlaceError::Invalid)
    );
    assert_eq!(
        edit("page", &added.id, "Published", true),
        Err(PlaceError::Undated)
    );
    assert_eq!(
        summarized(&places, "page"),
        [summary("Someday", None, None, false)]
    );
}

#[test]
fn a_saved_place_is_current_by_the_days_where_it_now_is() {
    let places = Places::new(Database::temporary());
    let added = places
        .create("page", place("Stockholm", Some("2026-12-17")), true)
        .unwrap();
    let current = |now| places.current("page", now).is_some();
    let noon = 1_797_465_600 + 12 * 3600;
    assert!(current(noon));
    assert!(!current(noon + 36 * 3600));
    let tokyo = NewPlace {
        latitude: 35.68,
        longitude: 139.69,
        ..place("Tokyo", Some("2026-12-17"))
    };
    places.update("page", &added.id, tokyo.clone()).unwrap();
    assert!(current(noon + 26 * 3600));
    assert!(!current(noon + 27 * 3600));
    places
        .edit(
            "page",
            &added.id,
            NewPlace {
                end_date: Some("2026-12-18".to_string()),
                ..tokyo
            },
            true,
        )
        .unwrap();
    assert!(current(noon + 27 * 3600));
    places
        .edit("page", &added.id, place("Undated", None), false)
        .unwrap();
    assert!(!current(noon));
}

#[test]
fn a_snapshot_is_kept_until_its_place_shows_another_picture() {
    let database = Database::temporary();
    let places = Places::new(database.clone());
    let today = Some("2026-12-17");
    let noon = 1_797_465_600 + 12 * 3600;
    assert_eq!(
        places.unpictured_current("page", noon),
        Err(PlaceError::NoCurrent)
    );
    let id = places
        .create("page", place("Stockholm", today), true)
        .unwrap()
        .id;
    assert_eq!(places.unpictured_current("page", noon), Ok(id.clone()));
    let key = format!("places/{id}/{}.jpg", "0123456789abcdef".repeat(2));
    let picture = format!("http://localhost:9000/files/{key}");
    places.set_snapshot("page", &id, &key, &picture).unwrap();
    assert_eq!(
        places.unpictured_current("page", noon),
        Err(PlaceError::Pictured)
    );
    assert_eq!(
        places.set_snapshot("page", &id, &key, &picture),
        Err(PlaceError::Pictured)
    );
    assert_eq!(
        places.set_snapshot("other", &id, &key, &picture),
        Err(PlaceError::NoCurrent)
    );
    assert!(places.feed("page", noon, 0).current.unwrap().has_picture);
    let pictured = |picture: &str| NewPlace {
        picture: Some(picture.to_string()),
        ..place("Stockholm", today)
    };
    assert_eq!(
        places.update("page", &id, pictured("http://localhost:9000/other.jpg")),
        Err(PlaceError::Invalid)
    );
    let saved = places.update("page", &id, pictured(&picture)).unwrap();
    assert_eq!(saved.details.picture, Some(picture.clone()));
    assert!(places.take_unused_snapshots().is_empty());
    let backup = super::saved(&database.lock(), "page").unwrap();
    places
        .update("page", &id, place("Stockholm", today))
        .unwrap();
    super::replace(&database.lock(), "page", &backup).unwrap();
    assert!(places.take_unused_snapshots().is_empty());
    assert!(places.feed("page", noon, 0).current.unwrap().has_picture);
    places
        .update("page", &id, place("Stockholm", today))
        .unwrap();
    assert_eq!(places.take_unused_snapshots(), [(key.clone(), id.clone())]);
    assert!(places.take_unused_snapshots().is_empty());
    super::replace(&database.lock(), "page", &backup).unwrap();
    assert!(!places.feed("page", noon, 0).current.unwrap().has_picture);
    places.remember_snapshot(&key, &id);
    assert_eq!(places.take_unused_snapshots().len(), 1);
    let other = NewPlace {
        picture: Some(format!("https://example.com/places/{id}/square.jpg")),
        ..place("Stockholm", today)
    };
    places.update("page", &id, other).unwrap();
    let backup = super::saved(&database.lock(), "page").unwrap();
    super::replace(&database.lock(), "page", &backup).unwrap();
    assert!(places.feed("page", noon, 0).current.unwrap().has_picture);
}
