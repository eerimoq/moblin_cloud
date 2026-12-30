use super::*;
use crate::accounts::{Accounts, Identity};
use crate::auto_clips::{AutoClips, ChannelClip, share};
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
    database: Arc<Database>,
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
            live: Live::new(database.clone()),
            database,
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
fn only_premium_twitch_streamers_with_a_published_place_today_are_checked() {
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
            platform: Platform::Twitch,
            login: "erik".to_string(),
            tags: vec!["food".to_string(), "beach".to_string()],
            date: "2026-12-17".to_string(),
            end_date: Some("2026-12-18".to_string()),
        }]
    );
    setup.accounts.set_premium("1", false).unwrap();
    assert_eq!(setup.names(), vec![]);
}

#[test]
fn a_place_is_current_and_live_from_half_a_day_before_its_days_start_there_to_a_day_after() {
    let setup = Setup::new();
    let page = setup.streamer(&Identity::twitch("1", "Erik", "erik"), "1", true);
    let stay = setup.published(&page, place("Stay", Some("2026-12-16"), Some("2026-12-17")));
    for (now, found) in [
        (1_797_332_399, false),
        (1_797_332_400, true),
        (1_797_634_799, true),
        (1_797_634_800, false),
    ] {
        let expected: Vec<String> = found.then(|| stay.clone()).into_iter().collect();
        let live: Vec<String> = setup
            .live
            .candidates(now)
            .into_iter()
            .map(|candidate| candidate.place)
            .collect();
        assert_eq!(live, expected);
        let current: Vec<String> = setup
            .places
            .current(&page, now)
            .into_iter()
            .map(|place| place.id)
            .collect();
        assert_eq!(current, expected);
    }
}

#[test]
fn the_label_the_live_stream_and_a_new_clip_are_at_the_same_place() {
    let setup = Setup::new();
    let page = setup.streamer(&Identity::twitch("1", "Erik", "erik"), "1", true);
    setup.accounts.set_auto_clips("1", true).unwrap();
    let trip = setup.published(&page, place("Trip", Some("2026-12-10"), Some("2026-12-16")));
    let today = setup.published(&page, place("Today", Some("2026-12-17"), None));
    let later = setup.published(&page, place("Later", Some("2026-12-19"), None));
    for (now, created_at, expected) in [
        (1_797_375_600, "2026-12-15T23:00:00Z", &trip),
        (1_797_461_999, "2026-12-16T22:59:59Z", &trip),
        (1_797_462_000, "2026-12-16T23:00:00Z", &today),
        (1_797_548_400, "2026-12-17T23:00:00Z", &today),
        (1_797_591_599, "2026-12-18T10:59:59Z", &today),
        (1_797_591_600, "2026-12-18T11:00:00Z", &later),
    ] {
        assert_eq!(&setup.places.current(&page, now).unwrap().id, expected);
        assert_eq!(&setup.live.candidates(now)[0].place, expected);
        let clip = ChannelClip {
            slug: "Clip".to_string(),
            title: "Clip".to_string(),
            thumbnail: None,
            created_at: created_at.to_string(),
            views: 1,
            featured: false,
        };
        let targets = AutoClips::new(setup.database.clone()).targets(now);
        let shared = share(&targets[0].places, vec![clip]);
        assert_eq!(shared.keys().collect::<Vec<_>>(), [expected]);
    }
}

#[test]
fn the_place_of_today_where_it_is_is_current_whatever_the_day_is_in_utc() {
    let setup = Setup::new();
    let page = setup.streamer(&Identity::twitch("1", "Erik", "erik"), "1", true);
    let at = |name: &str, latitude: f64, longitude: f64, date: &str| NewPlace {
        latitude,
        longitude,
        ..place(name, Some(date), None)
    };
    let tokyo = setup.published(&page, at("Tokyo", 35.68, 139.69, "2026-12-16"));
    let osaka = setup.published(&page, at("Osaka", 34.69, 135.5, "2026-12-17"));
    for (now, expected) in [(1_797_433_199, &tokyo), (1_797_433_200, &osaka)] {
        assert_eq!(&setup.places.current(&page, now).unwrap().id, expected);
    }
    let page = setup.streamer(&Identity::twitch("2", "Bob", "bob"), "2", true);
    let nuku = setup.published(&page, at("Nuku'alofa", -21.14, -175.2, "2026-12-16"));
    let vava = setup.published(&page, at("Vava'u", -18.65, -173.98, "2026-12-17"));
    for (now, expected) in [(1_797_418_799, &nuku), (1_797_418_800, &vava)] {
        assert_eq!(&setup.places.current(&page, now).unwrap().id, expected);
    }
    let page = setup.streamer(&Identity::twitch("3", "Kim", "kim"), "3", true);
    let seattle = setup.published(&page, at("Seattle", 47.61, -122.33, "2026-12-17"));
    let portland = setup.published(&page, at("Portland", 45.52, -122.68, "2026-12-18"));
    for (now, expected) in [(1_797_580_799, &seattle), (1_797_580_800, &portland)] {
        assert_eq!(&setup.places.current(&page, now).unwrap().id, expected);
    }
}

#[test]
fn a_private_place_is_never_current_nor_live() {
    let setup = Setup::new();
    let page = setup.streamer(&Identity::twitch("1", "Erik", "erik"), "1", true);
    setup
        .places
        .add(&page, place("Hotel", Some("2026-12-17"), None))
        .unwrap();
    assert_eq!(setup.places.current(&page, TODAY), None);
    assert_eq!(setup.live.candidates(TODAY), vec![]);
    let trip = setup.published(&page, place("Trip", Some("2026-12-10"), Some("2026-12-20")));
    assert_eq!(setup.places.current(&page, TODAY).unwrap().id, trip);
    let candidates = setup.live.candidates(TODAY);
    assert_eq!(candidates.len(), 1);
    assert_eq!(candidates[0].place, trip);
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
        setup.published(&page, place("Place", Some(date), Some("2026-12-18")));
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
        platform: Platform::Twitch,
        login: format!("login{user_id}"),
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
    let live = streaming(&candidates, &streams, &[]);
    assert_eq!(
        live[0],
        LiveStream {
            page: "b".to_string(),
            place: "place2".to_string(),
            name: "Place 2".to_string(),
            picture: None,
            latitude: 1.0,
            longitude: 2.0,
            platform: Platform::Twitch,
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
        platform: Platform::Twitch,
        login: "login1".to_string(),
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
            &[],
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

#[test]
fn times_are_utc() {
    assert_eq!(time(0), "1970-01-01T00:00:00Z");
    assert_eq!(time(TODAY + 61), "2026-12-17T15:01:01Z");
    assert_eq!(time(951_782_400 - 1), "2000-02-28T23:59:59Z");
}

#[test]
fn a_streamer_moblin_says_is_live_is_live_at_the_current_place_on_any_platform_without_premium() {
    let setup = Setup::new();
    let kick = setup.streamer(&Identity::kick("3", "Kim", "kim"), "3", false);
    let today = setup.published(&kick, place("Today", Some("2026-12-17"), None));
    setup.published(
        &kick,
        place("Earlier", Some("2026-12-10"), Some("2026-12-20")),
    );
    let nowhere = setup.streamer(&Identity::twitch("4", "Pia", "pia"), "4", false);
    setup
        .places
        .add(&nowhere, place("Private", Some("2026-12-17"), None))
        .unwrap();
    let banned = setup.streamer(&Identity::twitch("5", "Ben", "ben"), "5", false);
    setup.published(&banned, place("Today", Some("2026-12-17"), None));
    setup.accounts.set_banned("5", true).unwrap();
    let silent = setup.streamer(&Identity::twitch("6", "Sam", "sam"), "6", false);
    setup.published(&silent, place("Today", Some("2026-12-17"), None));
    assert_eq!(setup.live.reported(TODAY, &HashMap::new()), vec![]);
    let since = HashMap::from([
        (kick.clone(), TODAY - 60),
        (nowhere, TODAY),
        (banned, TODAY),
        ("unknown".to_string(), TODAY),
    ]);
    let reported = setup.live.reported(TODAY, &since);
    assert_eq!(reported.len(), 1);
    let live = streaming(&[], &HashMap::new(), &reported);
    assert_eq!(
        live,
        vec![LiveStream {
            page: kick,
            place: today,
            name: "Today".to_string(),
            picture: None,
            latitude: 59.33,
            longitude: 18.07,
            platform: Platform::Kick,
            login: "kim".to_string(),
            title: String::new(),
            viewers: 0,
            started_at: "2026-12-17T14:59:00Z".to_string(),
            thumbnail: None,
            tags: Vec::new(),
            date: "2026-12-17".to_string(),
            end_date: None,
        }]
    );
}

#[test]
fn what_twitch_answers_for_a_stream_wins_over_what_moblin_says() {
    let setup = Setup::new();
    let page = setup.streamer(&Identity::twitch("1", "Erik", "erik"), "1", true);
    setup.published(&page, place("Today", Some("2026-12-17"), None));
    let since = HashMap::from([(page.clone(), TODAY)]);
    let candidates = setup.live.candidates(TODAY);
    let reported = setup.live.reported(TODAY, &since);
    let streams = HashMap::from([("1".to_string(), stream("1", 5))]);
    let live = streaming(&candidates, &streams, &reported);
    assert_eq!(live.len(), 1);
    assert_eq!(live[0].title, "Title 1");
    let live = streaming(&candidates, &HashMap::new(), &reported);
    assert_eq!(live.len(), 1);
    assert_eq!(live[0].title, "");
    assert_eq!(live[0].login, "erik");
}

#[test]
fn a_streamer_with_only_google_is_not_shown_live() {
    let setup = Setup::new();
    let page = setup.streamer(&Identity::google("100", "Erik Lastname"), "1", true);
    setup.published(&page, place("Today", Some("2026-12-17"), None));
    let since = HashMap::from([(page, TODAY)]);
    assert_eq!(setup.live.reported(TODAY, &since), vec![]);
    setup
        .accounts
        .link("1", &Identity::kick("7", "Kim", "kim"))
        .unwrap();
    let reported = setup.live.reported(TODAY, &since);
    assert_eq!(reported.len(), 1);
    assert_eq!(reported[0].0.login, "kim");
}
