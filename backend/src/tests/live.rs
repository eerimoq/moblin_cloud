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

struct Setup {
    accounts: Accounts,
    places: Places,
    live: Live,
}

impl Setup {
    fn new() -> Self {
        let database = Database::temporary();
        Self {
            accounts: Accounts::new(database.clone()),
            places: Places::new(database.clone()),
            live: Live::new(database),
        }
    }

    fn streamer(&self, identity: &Identity, id: &str, premium: bool) -> String {
        let page = format!("page{id}");
        self.accounts
            .signed_in(identity, id.to_string(), page.clone(), format!("key{id}"))
            .unwrap();
        self.accounts.set_premium(id, premium).unwrap();
        page
    }

    fn published(&self, page: &str, place: NewPlace) -> String {
        let id = self.places.add(page, place).unwrap().id;
        self.places
            .publish(page, std::slice::from_ref(&id), true)
            .unwrap();
        id
    }

    fn names(&self) -> Vec<(String, String)> {
        self.live
            .candidates(TODAY)
            .into_iter()
            .map(|candidate| (candidate.page, candidate.user_id))
            .collect()
    }
}

fn stream(user_id: &str, viewers: u64) -> TwitchStream {
    TwitchStream {
        user_id: user_id.to_string(),
        login: format!("login{user_id}"),
        title: format!("Title {user_id}"),
        viewers,
        started_at: "2026-12-17T12:00:00Z".to_string(),
        thumbnail: String::new(),
    }
}

#[test]
fn days_are_utc_dates() {
    assert_eq!(day(0), "1970-01-01");
    assert_eq!(day(951_782_400), "2000-02-29");
    assert_eq!(day(951_782_400 - 1), "2000-02-28");
    assert_eq!(day(1_735_603_200 + DAY - 1), "2024-12-31");
    assert_eq!(day(1_735_603_200 + DAY), "2025-01-01");
    assert_eq!(day(TODAY), "2026-12-17");
    assert_eq!(day(4_107_542_400), "2100-03-01");
    assert_eq!(day(4_107_542_400 - 1), "2100-02-28");
}

#[test]
fn only_premium_twitch_streamers_with_a_published_place_around_today_are_checked() {
    let setup = Setup::new();
    let premium = setup.streamer(&Identity::twitch("1", "Erik", "erik"), "1", true);
    let today = setup.published(
        &premium,
        NewPlace {
            tags: vec!["Food".to_string(), "#Beach".to_string()],
            ..place("Today", Some("2026-12-17"), Some("2026-12-18"))
        },
    );
    let plain = setup.streamer(&Identity::twitch("2", "Bob", "bob"), "2", false);
    setup.published(&plain, place("Today", Some("2026-12-17"), None));
    let kick = setup.streamer(&Identity::kick("3", "Kim", "kim"), "3", true);
    setup.published(&kick, place("Today", Some("2026-12-17"), None));
    let private = setup.streamer(&Identity::twitch("4", "Pia", "pia"), "4", true);
    setup
        .places
        .add(&private, place("Today", Some("2026-12-17"), None))
        .unwrap();
    let banned = setup.streamer(&Identity::twitch("5", "Ben", "ben"), "5", true);
    setup.published(&banned, place("Today", Some("2026-12-17"), None));
    setup.accounts.set_banned("5", true).unwrap();
    let candidates = setup.live.candidates(TODAY);
    assert_eq!(
        candidates,
        vec![Candidate {
            page: premium,
            place: today,
            name: "Today".to_string(),
            picture: None,
            latitude: 59.33,
            longitude: 18.07,
            user_id: "1".to_string(),
            tags: vec!["food".to_string(), "beach".to_string()],
            date: "2026-12-17".to_string(),
            end_date: Some("2026-12-18".to_string()),
        }]
    );
    setup.accounts.set_premium("1", false).unwrap();
    assert_eq!(setup.names(), vec![]);
}

#[test]
fn a_place_counts_from_the_day_before_it_starts_to_the_day_after_it_ends() {
    let setup = Setup::new();
    let pages: Vec<String> = [
        (Some("2026-12-18"), None),
        (Some("2026-12-19"), None),
        (Some("2026-12-16"), None),
        (Some("2026-12-15"), None),
        (Some("2026-12-10"), Some("2026-12-16")),
        (Some("2026-12-10"), Some("2026-12-15")),
        (Some("2026-12-18"), Some("2026-12-30")),
        (None, None),
    ]
    .into_iter()
    .enumerate()
    .map(|(index, (date, end_date))| {
        let id = (index + 1).to_string();
        let page = setup.streamer(&Identity::twitch(&id, &id, &id), &id, true);
        setup.published(&page, place("Place", date, end_date));
        page
    })
    .collect();
    let mut found: Vec<String> = setup.names().into_iter().map(|(page, _)| page).collect();
    found.sort();
    assert_eq!(
        found,
        vec![
            pages[0].clone(),
            pages[2].clone(),
            pages[4].clone(),
            pages[6].clone()
        ]
    );
}

#[test]
fn the_place_with_the_latest_date_is_the_live_one() {
    let setup = Setup::new();
    let page = setup.streamer(&Identity::twitch("1", "Erik", "erik"), "1", true);
    setup.published(
        &page,
        place("Earlier", Some("2026-12-10"), Some("2026-12-20")),
    );
    let latest = setup.published(&page, place("Latest", Some("2026-12-17"), None));
    setup.published(&page, place("Older", Some("2026-12-16"), None));
    let candidates = setup.live.candidates(TODAY);
    assert_eq!(candidates.len(), 1);
    assert_eq!(candidates[0].place, latest);
}

#[test]
fn a_page_has_the_place_its_live_stream_shows_at() {
    let setup = Setup::new();
    let page = setup.streamer(&Identity::twitch("1", "Erik", "erik"), "1", true);
    assert_eq!(setup.live.place(&page, TODAY), None);
    setup.published(&page, place("Old", Some("2026-12-15"), None));
    setup.published(&page, place("Planned", Some("2026-12-19"), None));
    assert_eq!(setup.live.place(&page, TODAY), None);
    let stay = setup.published(&page, place("Stay", Some("2026-12-10"), Some("2026-12-16")));
    let tomorrow = setup.published(&page, place("Tomorrow", Some("2026-12-18"), None));
    setup
        .places
        .add(&page, place("Private", Some("2026-12-18"), None))
        .unwrap();
    let other = setup.streamer(&Identity::twitch("2", "Bob", "bob"), "2", true);
    setup.published(&other, place("Other", Some("2026-12-18"), None));
    assert_eq!(setup.live.place(&page, TODAY), Some(tomorrow.clone()));
    setup
        .places
        .publish(&page, std::slice::from_ref(&tomorrow), false)
        .unwrap();
    assert_eq!(setup.live.place(&page, TODAY), Some(stay));
    setup.accounts.set_premium("1", false).unwrap();
    assert_eq!(setup.live.place(&page, TODAY), None);
    let kick = setup.streamer(&Identity::kick("3", "Kim", "kim"), "3", true);
    setup.published(&kick, place("Today", Some("2026-12-17"), None));
    assert_eq!(setup.live.place(&kick, TODAY), None);
}

#[test]
fn at_most_500_streamers_are_checked_those_with_the_latest_places_first() {
    let setup = Setup::new();
    for index in 0..501 {
        let id = (index + 1).to_string();
        let page = setup.streamer(&Identity::twitch(&id, &id, &id), &id, true);
        let date = if index == 0 {
            "2026-12-16"
        } else {
            "2026-12-17"
        };
        setup.published(&page, place("Place", Some(date), None));
    }
    let candidates = setup.live.candidates(TODAY);
    assert_eq!(candidates.len(), 500);
    assert!(candidates.iter().all(|candidate| candidate.user_id != "1"));
}

#[test]
fn streams_in_any_category_are_live_with_the_most_viewers_first() {
    let candidate = |page: &str, user_id: &str| Candidate {
        page: page.to_string(),
        place: format!("place{user_id}"),
        name: format!("Place {user_id}"),
        picture: None,
        latitude: 1.0,
        longitude: 2.0,
        user_id: user_id.to_string(),
        tags: Vec::new(),
        date: "2026-12-17".to_string(),
        end_date: None,
    };
    let candidates = vec![
        candidate("a", "1"),
        candidate("b", "2"),
        candidate("c", "3"),
        candidate("d", "4"),
    ];
    let streams = HashMap::from([
        ("1".to_string(), stream("1", 5)),
        ("2".to_string(), stream("2", 50)),
        ("3".to_string(), stream("3", 20)),
    ]);
    let live = streaming(&candidates, &streams);
    assert_eq!(
        live[0],
        LiveStream {
            page: "b".to_string(),
            place: "place2".to_string(),
            name: "Place 2".to_string(),
            picture: None,
            latitude: 1.0,
            longitude: 2.0,
            login: "login2".to_string(),
            title: "Title 2".to_string(),
            viewers: 50,
            started_at: "2026-12-17T12:00:00Z".to_string(),
            thumbnail: None,
            tags: Vec::new(),
            date: "2026-12-17".to_string(),
            end_date: None,
        }
    );
    assert_eq!(
        live.iter()
            .map(|stream| (stream.page.as_str(), stream.viewers))
            .collect::<Vec<_>>(),
        vec![("b", 50), ("c", 20), ("a", 5)]
    );
}

#[test]
fn the_live_thumbnail_is_twitchs_preview_sized_for_the_map() {
    let candidate = Candidate {
        page: "a".to_string(),
        place: "place1".to_string(),
        name: "Place 1".to_string(),
        picture: None,
        latitude: 1.0,
        longitude: 2.0,
        user_id: "1".to_string(),
        tags: Vec::new(),
        date: "2026-12-17".to_string(),
        end_date: None,
    };
    let thumbnail = |url: &str| {
        let mut found = stream("1", 5);
        found.thumbnail = url.to_string();
        streaming(
            std::slice::from_ref(&candidate),
            &HashMap::from([("1".to_string(), found)]),
        )[0]
        .thumbnail
        .clone()
    };
    assert_eq!(
        thumbnail(
            "https://static-cdn.jtvnw.net/previews-ttv/live_user_login1-{width}x{height}.jpg"
        )
        .as_deref(),
        Some("https://static-cdn.jtvnw.net/previews-ttv/live_user_login1-440x248.jpg")
    );
    assert_eq!(thumbnail(""), None);
    assert_eq!(thumbnail("http://static-cdn.jtvnw.net/live.jpg"), None);
}
