use super::*;

fn window(start: &str, end: &str) -> Option<Window> {
    Some(Window {
        start: start.to_string(),
        end: end.to_string(),
    })
}

#[test]
fn a_window_is_the_day_with_14_hours_before_and_half_a_day_after() {
    assert_eq!(
        Window::of("2025-06-15", None),
        window("2025-06-14T10:00:00Z", "2025-06-16T12:00:00Z")
    );
    assert_eq!(
        Window::of("2025-01-01", None),
        window("2024-12-31T10:00:00Z", "2025-01-02T12:00:00Z")
    );
    assert_eq!(
        Window::of("2025-12-31", None),
        window("2025-12-30T10:00:00Z", "2026-01-01T12:00:00Z")
    );
    assert_eq!(
        Window::of("2024-03-01", None),
        window("2024-02-29T10:00:00Z", "2024-03-02T12:00:00Z")
    );
    assert_eq!(
        Window::of("2025-02-28", None),
        window("2025-02-27T10:00:00Z", "2025-03-01T12:00:00Z")
    );
    assert_eq!(
        Window::of("2025-04-30", None),
        window("2025-04-29T10:00:00Z", "2025-05-01T12:00:00Z")
    );
    assert_eq!(Window::of("2025-02-30", None), None);
    assert_eq!(Window::of("yesterday", None), None);
}

#[test]
fn a_window_of_a_range_is_its_days_with_14_hours_before_and_half_a_day_after() {
    assert_eq!(
        Window::of("2025-06-15", Some("2025-06-20")),
        window("2025-06-14T10:00:00Z", "2025-06-21T12:00:00Z")
    );
    assert_eq!(
        Window::of("2025-06-15", Some("2025-06-15")),
        window("2025-06-14T10:00:00Z", "2025-06-16T12:00:00Z")
    );
    assert_eq!(
        Window::of("2025-01-01", Some("2025-01-31")),
        window("2024-12-31T10:00:00Z", "2025-02-01T12:00:00Z")
    );
    assert_eq!(
        Window::of("2025-12-28", Some("2025-12-31")),
        window("2025-12-27T10:00:00Z", "2026-01-01T12:00:00Z")
    );
    assert_eq!(Window::of("2025-06-15", Some("2025-06-14")), None);
    assert_eq!(Window::of("2025-06-15", Some("2025-06-31")), None);
    assert_eq!(Window::of("2025-06-15", Some("later")), None);
    assert_eq!(Window::of("someday", Some("2025-06-15")), None);
}

#[test]
fn a_thumbnail_is_an_https_image() {
    assert_eq!(
        thumbnail("https://static-cdn.jtvnw.net/clip-preview-480x272.JPG?x=1"),
        Some("https://static-cdn.jtvnw.net/clip-preview-480x272.JPG?x=1".to_string())
    );
    assert_eq!(thumbnail(""), None);
    assert_eq!(thumbnail("http://static-cdn.jtvnw.net/clip.jpg"), None);
    assert_eq!(thumbnail("https://static-cdn.jtvnw.net/clip"), None);
    assert_eq!(
        thumbnail(&format!("https://example.com/{}.jpg", "a".repeat(500))),
        None
    );
}
