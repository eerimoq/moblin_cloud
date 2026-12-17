use reqwest::header::{HeaderMap, HeaderValue};

use super::*;

fn headers(limit: &str, remaining: &str, reset: &str) -> HeaderMap {
    let mut headers = HeaderMap::new();
    for (name, value) in [
        ("ratelimit-limit", limit),
        ("ratelimit-remaining", remaining),
        ("ratelimit-reset", reset),
    ] {
        headers.insert(name, HeaderValue::from_str(value).unwrap());
    }
    headers
}

#[test]
fn nothing_is_known_before_twitch_answers() {
    assert_eq!(RateLimit::default().stats(100), RateLimitStats::default());
}

#[test]
fn the_latest_bucket_and_the_peak_are_kept() {
    let limit = RateLimit::default();
    limit.record(&headers("800", "200", "160"), StatusCode::OK, 100);
    limit.record(&headers("800", "790", "161"), StatusCode::OK, 101);
    limit.record(&HeaderMap::new(), StatusCode::SERVICE_UNAVAILABLE, 102);
    assert_eq!(
        limit.stats(150),
        RateLimitStats {
            bucket: Some(Bucket {
                limit: 800,
                remaining: 790,
                reset: 161,
                seen: 101,
            }),
            peak: 600,
            requests: 3,
            throttled: 0,
        }
    );
}

#[test]
fn the_bucket_is_full_once_reset() {
    let limit = RateLimit::default();
    limit.record(
        &headers("800", "0", "160"),
        StatusCode::TOO_MANY_REQUESTS,
        100,
    );
    let stats = limit.stats(160);
    assert_eq!(stats.bucket.unwrap().remaining, 800);
    assert_eq!(stats.peak, 800);
    assert_eq!(stats.throttled, 1);
}

#[test]
fn unreadable_headers_are_ignored() {
    let limit = RateLimit::default();
    limit.record(&headers("800", "many", "160"), StatusCode::OK, 100);
    assert_eq!(limit.stats(100).bucket, None);
    assert_eq!(limit.stats(100).requests, 1);
}
