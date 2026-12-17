use std::sync::Mutex;

use reqwest::StatusCode;
use reqwest::header::HeaderMap;
use serde::Serialize;

#[derive(Default)]
pub struct RateLimit {
    stats: Mutex<RateLimitStats>,
}

#[derive(Clone, Default, Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RateLimitStats {
    pub bucket: Option<Bucket>,
    pub peak: u64,
    pub requests: u64,
    pub throttled: u64,
}

#[derive(Clone, Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Bucket {
    pub limit: u64,
    pub remaining: u64,
    pub reset: u64,
    pub seen: u64,
}

impl RateLimit {
    pub fn record(&self, headers: &HeaderMap, status: StatusCode, now: u64) {
        let number = |name: &str| headers.get(name)?.to_str().ok()?.trim().parse::<u64>().ok();
        let mut stats = self.stats.lock().unwrap();
        stats.requests += 1;
        if status == StatusCode::TOO_MANY_REQUESTS {
            stats.throttled += 1;
        }
        if let Some(limit) = number("ratelimit-limit")
            && let Some(remaining) = number("ratelimit-remaining")
            && let Some(reset) = number("ratelimit-reset")
        {
            let remaining = remaining.min(limit);
            stats.peak = stats.peak.max(limit - remaining);
            stats.bucket = Some(Bucket {
                limit,
                remaining,
                reset,
                seen: now,
            });
        }
    }

    pub fn stats(&self, now: u64) -> RateLimitStats {
        let mut stats = self.stats.lock().unwrap().clone();
        if let Some(bucket) = &mut stats.bucket
            && now >= bucket.reset
        {
            bucket.remaining = bucket.limit;
        }
        stats
    }
}

#[cfg(test)]
#[path = "tests/rate_limit.rs"]
mod tests;
