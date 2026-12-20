use super::*;
use crate::accounts::{Accounts, Identity};
use crate::places::{NewPlace, Places};

const TODAY: u64 = 1_797_465_600 + 15 * 60 * 60;

fn place(name: &str, date: Option<&str>, end_date: Option<&str>) -> NewPlace {
    NewPlace {
        latitude: 59.33,
        longitude: 18.07,
        name: name.to_string(),
        date: date.map(str::to_string),
        end_date: end_date.map(str::to_string),
        ..NewPlace::default()
    }
}

fn stay(place: &str, start: &str, end: &str, current: bool) -> Stay {
    Stay {
        place: place.to_string(),
        start: start.to_string(),
        end: end.to_string(),
        current,
    }
}

fn clip(slug: &str, created_at: &str, views: u64) -> ChannelClip {
    ChannelClip {
        slug: slug.to_string(),
        title: format!("Clip {slug}"),
        thumbnail: Some(format!("https://static-cdn.jtvnw.net/{slug}.jpg")),
        created_at: created_at.to_string(),
        views,
        featured: false,
    }
}

fn clips(count: usize) -> Vec<ChannelClip> {
    (0..count)
        .map(|index| clip(&format!("Clip{index}"), "2026-12-17T10:00:00Z", 100))
        .collect()
}

struct Setup {
    accounts: Accounts,
    places: Places,
    auto_clips: AutoClips,
}

impl Setup {
    fn new() -> Self {
        let database = Database::temporary();
        Self {
            accounts: Accounts::new(database.clone()),
            places: Places::new(database.clone()),
            auto_clips: AutoClips::new(database),
        }
    }

    fn streamer(&self, identity: &Identity, id: &str) -> String {
        let page = format!("page{id}");
        self.accounts
            .signed_in(identity, id.to_string(), page.clone(), format!("key{id}"))
            .unwrap();
        self.accounts.set_premium(id, true).unwrap();
        self.accounts.set_auto_clips(id, true).unwrap();
        page
    }

    fn stayed(&self, page: &str, name: &str, from: u64, until: Option<u64>) -> String {
        let id = self.places.add(page, place(name, None, None)).unwrap().id;
        self.auto_clips
            .database
            .lock()
            .execute(
                "UPDATE places SET selected = ?2, selected_at = ?3, unselected_at = ?4 WHERE id = ?1",
                params![id, until.is_none(), from, until],
            )
            .unwrap();
        id
    }

    fn links(&self, page: &str) -> Vec<(Vec<String>, Option<String>)> {
        let listed: serde_json::Value =
            serde_json::from_str(&self.places.list_json(page, true)).unwrap();
        listed["places"]
            .as_array()
            .unwrap()
            .iter()
            .map(|place| {
                (
                    place["links"]
                        .as_array()
                        .unwrap()
                        .iter()
                        .map(|link| link["url"].as_str().unwrap().to_string())
                        .collect(),
                    place["picture"].as_str().map(str::to_string),
                )
            })
            .collect()
    }

    fn pages(&self) -> Vec<String> {
        self.auto_clips
            .targets(TODAY)
            .into_iter()
            .map(|target| target.page)
            .collect()
    }
}

fn link(slug: &str) -> String {
    format!("https://clips.twitch.tv/{slug}")
}

#[test]
fn only_premium_twitch_streamers_who_turned_it_on_get_clips() {
    let setup = Setup::new();
    let on = setup.streamer(&Identity::twitch("1", "Erik", "erik"), "1");
    let today = setup.stayed(&on, "Today", TODAY - 3600, None);
    let off = setup.streamer(&Identity::twitch("2", "Bob", "bob"), "2");
    setup.accounts.set_auto_clips("2", false).unwrap();
    let kick = setup.streamer(&Identity::kick("3", "Kim", "kim"), "3");
    let banned = setup.streamer(&Identity::twitch("4", "Ben", "ben"), "4");
    setup.accounts.set_banned("4", true).unwrap();
    let plain = setup.streamer(&Identity::twitch("5", "Pia", "pia"), "5");
    setup.accounts.set_premium("5", false).unwrap();
    for page in [&off, &kick, &banned, &plain] {
        setup.stayed(page, "Today", TODAY - 3600, None);
    }
    assert_eq!(
        setup.auto_clips.targets(TODAY),
        vec![Target {
            page: on,
            user_id: "1".to_string(),
            places: vec![stay(
                &today,
                "2026-12-17T14:00:00Z",
                "2026-12-18T15:00:00Z",
                true
            )],
        }]
    );
    setup.accounts.set_premium("1", false).unwrap();
    assert_eq!(setup.pages(), Vec::<String>::new());
}

#[test]
fn a_place_gets_clips_while_it_is_current_and_for_a_week_after_and_never_by_its_days() {
    let setup = Setup::new();
    let week = 7 * 24 * 60 * 60;
    let pages: Vec<String> = [
        Some((TODAY - 3 * week, None)),
        Some((TODAY - 3 * week, Some(TODAY - week))),
        Some((TODAY - 3 * week, Some(TODAY - week - 1))),
        None,
    ]
    .into_iter()
    .enumerate()
    .map(|(index, times)| {
        let id = (index + 1).to_string();
        let page = setup.streamer(&Identity::twitch(&id, &id, &id), &id);
        match times {
            Some((from, until)) => {
                setup.stayed(&page, "Place", from, until);
            }
            None => {
                setup
                    .places
                    .add(&page, place("Place", Some("2026-12-17"), None))
                    .unwrap();
            }
        }
        page
    })
    .collect();
    let mut found = setup.pages();
    found.sort();
    assert_eq!(found, vec![pages[0].clone(), pages[1].clone()]);
}

#[test]
fn an_accounts_places_are_asked_for_together_from_its_first_to_its_last_moment() {
    let setup = Setup::new();
    let day = 24 * 60 * 60;
    let page = setup.streamer(&Identity::twitch("1", "Erik", "erik"), "1");
    let first = setup.stayed(&page, "First", TODAY - 5 * day, Some(TODAY - 3 * day));
    let second = setup.stayed(&page, "Second", TODAY - 3 * day, None);
    let targets = setup.auto_clips.targets(TODAY);
    assert_eq!(
        targets,
        vec![Target {
            page,
            user_id: "1".to_string(),
            places: vec![
                stay(
                    &second,
                    "2026-12-14T15:00:00Z",
                    "2026-12-18T15:00:00Z",
                    true
                ),
                stay(
                    &first,
                    "2026-12-12T15:00:00Z",
                    "2026-12-14T15:00:00Z",
                    false
                ),
            ],
        }]
    );
    assert_eq!(
        targets[0].window(),
        Some(Window {
            start: "2026-12-12T15:00:00Z".to_string(),
            end: "2026-12-18T15:00:00Z".to_string(),
        })
    );
}

#[test]
fn at_most_500_accounts_are_asked_for_with_the_latest_current_places_first() {
    let setup = Setup::new();
    for index in 0..501 {
        let id = index.to_string();
        let page = setup.streamer(&Identity::twitch(&id, &id, &id), &id);
        let from = if index == 0 {
            TODAY - 7200
        } else {
            TODAY - 3600
        };
        setup.stayed(&page, "Place", from, None);
    }
    let pages = setup.pages();
    assert_eq!(pages.len(), 500);
    assert!(!pages.contains(&"page0".to_string()));
}

#[test]
fn a_clip_goes_to_the_place_that_was_current_when_it_was_made_and_else_to_none() {
    let places = vec![
        stay(
            "second",
            "2026-12-17T14:00:00Z",
            "2026-12-18T15:00:00Z",
            true,
        ),
        stay(
            "first",
            "2026-12-17T09:00:00Z",
            "2026-12-17T12:00:00Z",
            false,
        ),
    ];
    let shared = share(
        &places,
        vec![
            clip("Before", "2026-12-17T08:59:59Z", 9),
            clip("Early", "2026-12-17T09:00:00Z", 8),
            clip("Late", "2026-12-17T11:59:59Z", 7),
            clip("Between", "2026-12-17T12:00:00Z", 6),
            clip("Moved", "2026-12-17T14:00:00Z", 5),
            clip("Bad", "", 9),
        ],
    );
    let slugs = |place: &str| -> Vec<&str> {
        shared[place]
            .iter()
            .map(|clip| clip.slug.as_str())
            .collect()
    };
    assert_eq!(slugs("first"), vec!["Early", "Late"]);
    assert_eq!(slugs("second"), vec!["Moved"]);
    assert_eq!(shared.len(), 2);
}

#[test]
fn a_clip_the_streamer_removed_is_never_added_again() {
    let setup = Setup::new();
    let page = setup.streamer(&Identity::twitch("1", "Erik", "erik"), "1");
    let id = setup
        .places
        .add(&page, place("Today", Some("2026-12-17"), None))
        .unwrap()
        .id;
    setup.auto_clips.add(&page, &id, &clips(2)).unwrap();
    setup
        .places
        .update(
            &page,
            &id,
            NewPlace {
                links: vec![Link {
                    url: link("Clip1"),
                    ..Link::default()
                }],
                ..place("Today", Some("2026-12-17"), None)
            },
        )
        .unwrap();
    assert!(setup.auto_clips.add(&page, &id, &clips(3)).unwrap());
    assert_eq!(
        setup.links(&page),
        vec![(vec![link("Clip1"), link("Clip2")], None)]
    );
}

#[test]
fn clips_only_fill_the_links_up_to_ten_and_keep_the_streamers_own() {
    let setup = Setup::new();
    let page = setup.streamer(&Identity::twitch("1", "Erik", "erik"), "1");
    let own: Vec<String> = (0..7)
        .map(|index| format!("https://example.com/{index}"))
        .collect();
    let id = setup
        .places
        .add(
            &page,
            NewPlace {
                picture: Some("https://example.com/own.jpg".to_string()),
                links: own
                    .iter()
                    .map(|url| Link {
                        url: url.clone(),
                        ..Link::default()
                    })
                    .chain([Link {
                        url: link("Clip0"),
                        ..Link::default()
                    }])
                    .collect(),
                ..place("Today", Some("2026-12-17"), None)
            },
        )
        .unwrap()
        .id;
    assert!(setup.auto_clips.add(&page, &id, &clips(5)).unwrap());
    let mut expected = own;
    expected.extend([link("Clip0"), link("Clip1"), link("Clip2")]);
    assert_eq!(
        setup.links(&page),
        vec![(expected, Some("https://example.com/own.jpg".to_string()))]
    );
}

#[test]
fn no_clips_are_added_once_it_is_turned_off_and_a_removed_place_forgets_its_clips() {
    let setup = Setup::new();
    let page = setup.streamer(&Identity::twitch("1", "Erik", "erik"), "1");
    let id = setup
        .places
        .add(&page, place("Today", Some("2026-12-17"), None))
        .unwrap()
        .id;
    setup.accounts.set_auto_clips("1", false).unwrap();
    assert!(!setup.auto_clips.add(&page, &id, &clips(1)).unwrap());
    setup.accounts.set_auto_clips("1", true).unwrap();
    assert!(setup.auto_clips.add(&page, &id, &clips(1)).unwrap());
    setup.places.remove(&page, &id).unwrap();
    let remembered: u64 = setup
        .auto_clips
        .database
        .read()
        .query_row("SELECT count(*) FROM place_auto_clips", [], |row| {
            row.get(0)
        })
        .unwrap();
    assert_eq!(remembered, 0);
    assert!(!setup.auto_clips.add(&page, &id, &clips(1)).unwrap());
}

#[test]
fn a_place_that_is_no_longer_current_is_asked_for_again_only_after_12_hours() {
    let setup = Setup::new();
    let page = setup.streamer(&Identity::twitch("1", "Erik", "erik"), "1");
    let ended = setup.stayed(&page, "Ended", TODAY - 3 * 86400, Some(TODAY - 86400));
    let ongoing = setup.stayed(&page, "Ongoing", TODAY - 86400, None);
    let places = |now: u64| -> Vec<String> {
        setup
            .auto_clips
            .targets(now)
            .into_iter()
            .flat_map(|target| target.places)
            .map(|place| place.place)
            .collect()
    };
    assert_eq!(places(TODAY), vec![ongoing.clone(), ended.clone()]);
    setup
        .auto_clips
        .checked(&setup.auto_clips.targets(TODAY)[0], TODAY);
    assert_eq!(places(TODAY), vec![ongoing.clone()]);
    assert_eq!(places(TODAY + 12 * 60 * 60 - 1), vec![ongoing.clone()]);
    assert_eq!(places(TODAY + 12 * 60 * 60), vec![ongoing, ended]);
    setup.places.remove(&page, &places(TODAY)[0]).unwrap();
    setup
        .auto_clips
        .checked(&setup.auto_clips.targets(TODAY)[0], TODAY);
    assert_eq!(setup.auto_clips.targets(TODAY + 60), vec![]);
}

fn ranked(views: &[(&str, u64)]) -> Vec<ChannelClip> {
    let mut clips: Vec<ChannelClip> = views
        .iter()
        .map(|(slug, views)| clip(slug, "2026-12-17T10:00:00Z", *views))
        .collect();
    clips.sort_by_key(|clip| std::cmp::Reverse(clip.views));
    clips
}

fn thumbnail(slug: &str) -> Option<String> {
    Some(format!("https://static-cdn.jtvnw.net/{slug}.jpg"))
}

#[test]
fn a_picture_the_streamer_chose_stays_and_a_clip_twitch_no_longer_answers_is_kept() {
    let setup = Setup::new();
    let page = setup.streamer(&Identity::twitch("1", "Erik", "erik"), "1");
    let id = setup
        .places
        .add(&page, place("Today", Some("2026-12-17"), None))
        .unwrap()
        .id;
    assert!(
        setup
            .auto_clips
            .add(&page, &id, &ranked(&[("A", 50), ("B", 40)]))
            .unwrap()
    );
    assert_eq!(
        setup.links(&page),
        vec![(vec![link("A"), link("B")], thumbnail("A"))]
    );
    setup
        .places
        .update(
            &page,
            &id,
            NewPlace {
                picture: Some("https://example.com/own.jpg".to_string()),
                links: vec![
                    Link {
                        url: link("A"),
                        ..Link::default()
                    },
                    Link {
                        url: link("B"),
                        ..Link::default()
                    },
                ],
                ..place("Today", Some("2026-12-17"), None)
            },
        )
        .unwrap();
    assert!(
        setup
            .auto_clips
            .add(&page, &id, &ranked(&[("C", 90), ("B", 40)]))
            .unwrap()
    );
    assert_eq!(
        setup.links(&page),
        vec![(
            vec![link("A"), link("B"), link("C")],
            Some("https://example.com/own.jpg".to_string()),
        )]
    );
}

fn with_own_links(setup: &Setup, page: &str) -> String {
    setup
        .places
        .add(
            page,
            NewPlace {
                links: (0..5)
                    .map(|index| Link {
                        url: format!("https://example.com/{index}"),
                        ..Link::default()
                    })
                    .collect(),
                ..place("Today", Some("2026-12-17"), None)
            },
        )
        .unwrap()
        .id
}

fn added(setup: &Setup, page: &str) -> (Vec<String>, Option<String>) {
    let (links, picture) = setup.links(page).remove(0);
    (links[5..].to_vec(), picture)
}

#[test]
fn clips_are_added_up_to_all_ten_links_with_the_first_ones_thumbnail_as_picture() {
    let setup = Setup::new();
    let page = setup.streamer(&Identity::twitch("1", "Erik", "erik"), "1");
    let id = setup
        .places
        .add(&page, place("Today", Some("2026-12-17"), None))
        .unwrap()
        .id;
    assert!(setup.auto_clips.add(&page, &id, &clips(12)).unwrap());
    assert_eq!(
        setup.links(&page),
        vec![(
            (0..10).map(|index| link(&format!("Clip{index}"))).collect(),
            Some("https://static-cdn.jtvnw.net/Clip0.jpg".to_string()),
        )]
    );
    assert!(!setup.auto_clips.add(&page, &id, &clips(12)).unwrap());
}

#[test]
fn a_more_viewed_clip_replaces_the_least_viewed_added_one_and_the_picture_follows_the_top() {
    let setup = Setup::new();
    let page = setup.streamer(&Identity::twitch("1", "Erik", "erik"), "1");
    let id = with_own_links(&setup, &page);
    let mut views = vec![("A", 50), ("B", 40), ("C", 30), ("D", 20), ("E", 10)];
    assert!(setup.auto_clips.add(&page, &id, &ranked(&views)).unwrap());
    views.push(("F", 5));
    assert!(!setup.auto_clips.add(&page, &id, &ranked(&views)).unwrap());
    views[5] = ("F", 90);
    assert!(setup.auto_clips.add(&page, &id, &ranked(&views)).unwrap());
    assert_eq!(
        added(&setup, &page),
        (
            vec![link("A"), link("B"), link("C"), link("D"), link("F")],
            thumbnail("F")
        )
    );
    views[4] = ("E", 95);
    assert!(setup.auto_clips.add(&page, &id, &ranked(&views)).unwrap());
    assert_eq!(
        added(&setup, &page),
        (
            vec![link("A"), link("B"), link("C"), link("F"), link("E")],
            thumbnail("E")
        )
    );
}

#[test]
fn a_replaced_clip_comes_back_when_it_climbs_again() {
    let setup = Setup::new();
    let page = setup.streamer(&Identity::twitch("1", "Erik", "erik"), "1");
    let id = with_own_links(&setup, &page);
    let mut views = vec![("A", 50), ("B", 40), ("C", 30), ("D", 20), ("E", 10)];
    setup.auto_clips.add(&page, &id, &ranked(&views)).unwrap();
    views.push(("F", 15));
    assert!(setup.auto_clips.add(&page, &id, &ranked(&views)).unwrap());
    assert!(!added(&setup, &page).0.contains(&link("E")));
    views[4] = ("E", 60);
    assert!(setup.auto_clips.add(&page, &id, &ranked(&views)).unwrap());
    assert_eq!(
        added(&setup, &page).0,
        vec![link("A"), link("B"), link("C"), link("D"), link("E")]
    );
}

#[test]
fn featured_clips_come_before_more_viewed_ones() {
    let featured = |slug: &str, views: u64| ChannelClip {
        featured: true,
        ..clip(slug, "2026-12-17T10:00:00Z", views)
    };
    let shared = share(
        &[stay(
            "today",
            "2026-12-17T00:00:00Z",
            "2026-12-18T00:00:00Z",
            true,
        )],
        vec![
            clip("Viewed", "2026-12-17T10:00:00Z", 900),
            featured("Starred", 3),
            clip("Other", "2026-12-17T10:00:00Z", 50),
            featured("Loved", 7),
        ],
    );
    let slugs: Vec<&str> = shared["today"]
        .iter()
        .map(|clip| clip.slug.as_str())
        .collect();
    assert_eq!(slugs, vec!["Loved", "Starred", "Viewed", "Other"]);
    let setup = Setup::new();
    let page = setup.streamer(&Identity::twitch("1", "Erik", "erik"), "1");
    let id = with_own_links(&setup, &page);
    let mut ranked: Vec<ChannelClip> = (0..5)
        .map(|index| clip(&format!("Clip{index}"), "2026-12-17T10:00:00Z", 100))
        .collect();
    setup.auto_clips.add(&page, &id, &ranked).unwrap();
    ranked.insert(0, featured("Starred", 1));
    assert!(setup.auto_clips.add(&page, &id, &ranked).unwrap());
    assert_eq!(
        added(&setup, &page),
        (
            vec![
                link("Clip0"),
                link("Clip1"),
                link("Clip2"),
                link("Clip3"),
                link("Starred")
            ],
            thumbnail("Starred")
        )
    );
}

impl Setup {
    fn stored(&self, page: &str) -> Vec<Link> {
        let listed: serde_json::Value =
            serde_json::from_str(&self.places.list_json(page, true)).unwrap();
        serde_json::from_value(listed["places"][0]["links"].clone()).unwrap()
    }

    fn save(&self, page: &str, id: &str, links: Vec<Link>) {
        self.places
            .update(
                page,
                id,
                NewPlace {
                    links,
                    ..place("Today", Some("2026-12-17"), None)
                },
            )
            .unwrap();
    }
}

#[test]
fn an_added_clip_the_streamer_changed_is_never_replaced() {
    let setup = Setup::new();
    let page = setup.streamer(&Identity::twitch("1", "Erik", "erik"), "1");
    let id = with_own_links(&setup, &page);
    let mut views = vec![("A", 50), ("B", 40), ("C", 30), ("D", 20), ("E", 10)];
    setup.auto_clips.add(&page, &id, &ranked(&views)).unwrap();
    let mut links = setup.stored(&page);
    links[9].description = Some("Our favourite".to_string());
    setup.save(&page, &id, links);
    views.push(("F", 90));
    assert!(setup.auto_clips.add(&page, &id, &ranked(&views)).unwrap());
    assert_eq!(
        added(&setup, &page).0,
        vec![link("A"), link("B"), link("C"), link("E"), link("F")]
    );
    assert_eq!(
        setup.stored(&page)[8].description.as_deref(),
        Some("Our favourite")
    );
}

#[test]
fn an_added_clip_the_streamer_removed_and_linked_again_is_theirs() {
    let setup = Setup::new();
    let page = setup.streamer(&Identity::twitch("1", "Erik", "erik"), "1");
    let id = with_own_links(&setup, &page);
    let mut views = vec![("A", 50), ("B", 40), ("C", 30), ("D", 20), ("E", 10)];
    setup.auto_clips.add(&page, &id, &ranked(&views)).unwrap();
    let mut links = setup.stored(&page);
    let removed = links.remove(5);
    setup.save(&page, &id, links.clone());
    links.push(removed);
    setup.save(&page, &id, links);
    views.push(("F", 90));
    assert!(setup.auto_clips.add(&page, &id, &ranked(&views)).unwrap());
    assert_eq!(
        added(&setup, &page).0,
        vec![link("B"), link("C"), link("D"), link("A"), link("F")]
    );
    views[0] = ("A", 1);
    views.push(("G", 80));
    setup.auto_clips.add(&page, &id, &ranked(&views)).unwrap();
    assert!(added(&setup, &page).0.contains(&link("A")));
}

#[test]
fn the_streamers_own_copy_of_an_added_clip_stays_when_the_added_one_is_replaced() {
    let setup = Setup::new();
    let page = setup.streamer(&Identity::twitch("1", "Erik", "erik"), "1");
    let id = with_own_links(&setup, &page);
    let mut views = vec![("A", 50), ("B", 40), ("C", 30), ("D", 20)];
    setup.auto_clips.add(&page, &id, &ranked(&views)).unwrap();
    let mut links = setup.stored(&page);
    links.push(links[8].clone());
    setup.save(&page, &id, links);
    views.push(("E", 90));
    assert!(setup.auto_clips.add(&page, &id, &ranked(&views)).unwrap());
    assert_eq!(
        added(&setup, &page).0,
        vec![link("A"), link("B"), link("C"), link("D"), link("E")]
    );
    views[3] = ("D", 95);
    setup.auto_clips.add(&page, &id, &ranked(&views)).unwrap();
    assert_eq!(
        added(&setup, &page).0,
        vec![link("A"), link("B"), link("C"), link("D"), link("E")]
    );
}

#[test]
fn an_added_clips_title_is_cut_to_what_a_link_may_have_so_the_place_still_saves() {
    let setup = Setup::new();
    let page = setup.streamer(&Identity::twitch("1", "Erik", "erik"), "1");
    let id = with_own_links(&setup, &page);
    let mut long = clip("Long", "2026-12-17T10:00:00Z", 10);
    long.title = format!("{}  {}", "a".repeat(99), "b".repeat(50));
    setup.auto_clips.add(&page, &id, &[long.clone()]).unwrap();
    let links = setup.stored(&page);
    assert_eq!(links[5].description, Some("a".repeat(99)));
    setup.save(&page, &id, links);
    let mut ranked: Vec<ChannelClip> = (0..5)
        .map(|index| clip(&format!("Clip{index}"), "2026-12-17T10:00:00Z", 100))
        .collect();
    ranked.push(long);
    assert!(setup.auto_clips.add(&page, &id, &ranked).unwrap());
    assert!(!added(&setup, &page).0.contains(&link("Long")));
}
