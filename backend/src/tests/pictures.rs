use super::*;

fn window(start: &str, end: &str) -> Option<Window> {
    Some(Window {
        start: start.to_string(),
        end: end.to_string(),
    })
}

fn picture(url: &str) -> Picture {
    Picture {
        url: url.to_string(),
        title: "Clip".to_string(),
    }
}

#[test]
fn a_window_is_the_day_and_half_a_day_each_side() {
    assert_eq!(
        Window::of("2025-06-15"),
        window("2025-06-14T12:00:00Z", "2025-06-16T12:00:00Z")
    );
    assert_eq!(
        Window::of("2025-01-01"),
        window("2024-12-31T12:00:00Z", "2025-01-02T12:00:00Z")
    );
    assert_eq!(
        Window::of("2025-12-31"),
        window("2025-12-30T12:00:00Z", "2026-01-01T12:00:00Z")
    );
    assert_eq!(
        Window::of("2024-03-01"),
        window("2024-02-29T12:00:00Z", "2024-03-02T12:00:00Z")
    );
    assert_eq!(
        Window::of("2025-02-28"),
        window("2025-02-27T12:00:00Z", "2025-03-01T12:00:00Z")
    );
    assert_eq!(
        Window::of("2025-04-30"),
        window("2025-04-29T12:00:00Z", "2025-05-01T12:00:00Z")
    );
    assert_eq!(Window::of("2025-02-30"), None);
    assert_eq!(Window::of("yesterday"), None);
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

#[test]
fn a_few_pictures_are_the_first_8_without_repeats() {
    let urls = ["a", "b", "a", "c", "d", "e", "f", "g", "h", "i"]
        .map(|name| format!("https://example.com/{name}.jpg"));
    let pictures = few(urls.iter().map(|url| picture(url)));
    assert_eq!(
        pictures
            .iter()
            .map(|picture| picture.url.as_str())
            .collect::<Vec<&str>>(),
        [
            "https://example.com/a.jpg",
            "https://example.com/b.jpg",
            "https://example.com/c.jpg",
            "https://example.com/d.jpg",
            "https://example.com/e.jpg",
            "https://example.com/f.jpg",
            "https://example.com/g.jpg",
            "https://example.com/h.jpg",
        ]
    );
}
