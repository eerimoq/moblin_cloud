use super::*;

fn utc(time: &str) -> i64 {
    chrono::DateTime::parse_from_rfc3339(time)
        .unwrap()
        .timestamp()
}

fn spans(latitude: f64, longitude: f64, date: &str, end: Option<&str>) -> (i64, i64) {
    span(latitude, longitude, date, end).unwrap()
}

#[test]
fn a_places_days_start_and_end_at_midnight_where_it_is() {
    for (latitude, longitude, start, end) in [
        (59.33, 18.07, "2026-12-16T23:00:00Z", "2026-12-17T23:00:00Z"),
        (
            35.68,
            139.69,
            "2026-12-16T15:00:00Z",
            "2026-12-17T15:00:00Z",
        ),
        (
            34.05,
            -118.24,
            "2026-12-17T08:00:00Z",
            "2026-12-18T08:00:00Z",
        ),
        (
            -36.85,
            174.76,
            "2026-12-16T11:00:00Z",
            "2026-12-17T11:00:00Z",
        ),
        (
            -21.14,
            -175.2,
            "2026-12-16T11:00:00Z",
            "2026-12-17T11:00:00Z",
        ),
        (
            1.87,
            -157.43,
            "2026-12-16T10:00:00Z",
            "2026-12-17T10:00:00Z",
        ),
        (
            0.19,
            -176.48,
            "2026-12-17T12:00:00Z",
            "2026-12-18T12:00:00Z",
        ),
        (27.7, 85.32, "2026-12-16T18:15:00Z", "2026-12-17T18:15:00Z"),
    ] {
        assert_eq!(
            spans(latitude, longitude, "2026-12-17", None),
            (utc(start), utc(end)),
            "{latitude}, {longitude}"
        );
    }
}

#[test]
fn a_place_of_several_days_ends_after_its_last_day() {
    assert_eq!(
        spans(59.33, 18.07, "2026-12-17", Some("2026-12-19")),
        (utc("2026-12-16T23:00:00Z"), utc("2026-12-19T23:00:00Z"))
    );
    assert_eq!(
        spans(59.33, 18.07, "2026-12-17", Some("2026-12-17")),
        spans(59.33, 18.07, "2026-12-17", None)
    );
    assert_eq!(
        spans(59.33, 18.07, "2026-12-17", Some("2026-12-10")),
        spans(59.33, 18.07, "2026-12-17", None)
    );
}

#[test]
fn days_follow_daylight_saving_time() {
    assert_eq!(
        spans(59.33, 18.07, "2026-03-28", Some("2026-03-29")),
        (utc("2026-03-27T23:00:00Z"), utc("2026-03-29T22:00:00Z"))
    );
    assert_eq!(
        spans(59.33, 18.07, "2026-10-25", None),
        (utc("2026-10-24T22:00:00Z"), utc("2026-10-25T23:00:00Z"))
    );
}

#[test]
fn a_day_without_a_midnight_starts_when_its_clock_does() {
    assert_eq!(
        spans(30.04, 31.24, "2026-04-24", None),
        (utc("2026-04-23T22:00:00Z"), utc("2026-04-24T21:00:00Z"))
    );
}

#[test]
fn a_place_at_sea_has_the_time_of_its_longitude() {
    assert_eq!(
        spans(30.0, -40.0, "2026-12-17", None),
        (utc("2026-12-17T03:00:00Z"), utc("2026-12-18T03:00:00Z"))
    );
}

#[test]
fn a_day_that_is_no_date_has_no_span() {
    assert_eq!(span(59.33, 18.07, "2026-02-30", None), None);
    assert_eq!(span(59.33, 18.07, "yesterday", None), None);
}
