use super::*;

#[test]
fn twitch_clips_are_found_in_links() {
    let slug = "AwkwardHelplessSalamander-AbC_123xyz";
    for link in [
        format!("https://clips.twitch.tv/{slug}"),
        format!(" clips.twitch.tv/{slug}?tt_medium=x "),
        format!("https://www.twitch.tv/someone/clip/{slug}"),
        format!("https://m.twitch.tv/someone/clip/{slug}?filter=clips"),
        format!("https://clips.twitch.tv/embed?clip={slug}&parent=x"),
    ] {
        assert_eq!(twitch_slug(&link).as_deref(), Some(slug), "{link}");
    }
    for link in [
        "",
        "AwkwardHelplessSalamander",
        "https://www.twitch.tv/someone",
        "https://www.twitch.tv/someone/clip/",
        "https://www.twitch.tv/videos/123",
        "https://clips.twitch.tv/",
        "https://clips.twitch.tv/embed",
        "https://clips.twitch.tv/Bad%22Slug",
        "https://clips.twitch.tv.evil.example/Slug",
        "https://evil.example/someone/clip/Slug",
        "https://youtu.be/dQw4w9WgXcQ",
        "https://kick.com/someone/clips/clip_01M86Z1Z62360AM4D5KT55H4GS",
    ] {
        assert_eq!(twitch_slug(link), None, "{link}");
    }
}

#[test]
fn only_https_thumbnails_are_shown() {
    assert!(is_https("https://static-cdn.jtvnw.net/clip.jpg"));
    assert!(!is_https("http://static-cdn.jtvnw.net/clip.jpg"));
    assert!(!is_https("javascript:alert(1)"));
}

#[test]
fn kick_clips_are_found_in_links() {
    for link in [
        "https://kick.com/someone/clips/clip_01M86Z1Z62360AM4D5KT55H4GS",
        " https://www.kick.com/someone/clips/clip_01M86Z1Z62360AM4D5KT55H4GS/ ",
        "https://kick.com/someone/clips/clip_01M86Z1Z62360AM4D5KT55H4GS?ref=share",
        "https://kick.com/someone?clip=clip_01M86Z1Z62360AM4D5KT55H4GS",
        "https://m.kick.com/someone/?clip=clip_01M86Z1Z62360AM4D5KT55H4GS",
    ] {
        assert_eq!(
            kick_clip(link),
            Some(KickClip {
                channel: "someone".to_string(),
                id: "clip_01M86Z1Z62360AM4D5KT55H4GS".to_string(),
            }),
            "{link}"
        );
    }
    for link in [
        "",
        "kick.com/someone/clips/clip_01M86Z1Z62360AM4D5KT55H4GS",
        "http://kick.com/someone/clips/clip_01M86Z1Z62360AM4D5KT55H4GS",
        "https://kick.com/someone",
        "https://kick.com/someone/clips",
        "https://kick.com/someone/clips/",
        "https://kick.com/someone/clips/01M86Z1Z62360AM4D5KT55H4GS",
        "https://kick.com/someone/videos/clip_01M86Z1Z62360AM4D5KT55H4GS",
        "https://kick.com/someone?clip=clip_bad%22id",
        "https://kick.com/some%20one/clips/clip_01M86Z1Z62360AM4D5KT55H4GS",
        "https://kick.com.evil.example/someone/clips/clip_01M86Z1Z62360AM4D5KT55H4GS",
        "https://clips.twitch.tv/clip_01M86Z1Z62360AM4D5KT55H4GS",
    ] {
        assert_eq!(kick_clip(link), None, "{link}");
    }
}

#[test]
fn a_kick_clip_pages_thumbnail_is_an_image_at_kicks_clip_host() {
    let page = |image: &str| {
        format!(
            "<head><meta property=\"og:title\" content=\"A clip\"/>\
             <meta property=\"og:image\" content=\"{image}\"/>\
             <meta property=\"og:image:alt\" content=\"A clip\"/></head>"
        )
    };
    assert_eq!(
        kick_thumbnail(&page(
            "https://clips.kick.com/clips/1d/clip_01M86Z/thumbnail.webp"
        ))
        .as_deref(),
        Some("https://clips.kick.com/clips/1d/clip_01M86Z/thumbnail.webp")
    );
    for image in [
        "https://kick.com/img/kick-social-logo-1600x840.png",
        "http://clips.kick.com/clips/1d/clip_01M86Z/thumbnail.webp",
        "https://clips.kick.com/clips/1d/clip_01M86Z/playlist.m3u8",
        "https://clips.kick.com.evil.example/thumbnail.webp",
        "",
    ] {
        assert_eq!(kick_thumbnail(&page(image)), None, "{image}");
    }
    assert_eq!(kick_thumbnail("<head></head>"), None);
    assert_eq!(
        kick_thumbnail("<meta property=\"og:image\" content=\"https://clips.kick.com/a.webp"),
        None
    );
}
