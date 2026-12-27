use std::sync::LazyLock;

use chrono::{Duration, NaiveDate, NaiveTime, TimeZone};
use chrono_tz::Tz;
use tzf_rs::EmbeddedFinder;

static FINDER: LazyLock<EmbeddedFinder> = LazyLock::new(EmbeddedFinder::new);

fn starts(zone: Option<Tz>, longitude: f64, day: NaiveDate) -> i64 {
    let midnight = day.and_time(NaiveTime::MIN);
    zone.and_then(|zone| {
        zone.from_local_datetime(&midnight).earliest().or_else(|| {
            zone.from_local_datetime(&(midnight + Duration::hours(1)))
                .earliest()
        })
    })
    .map(|start| start.timestamp())
    .unwrap_or_else(|| midnight.and_utc().timestamp() - (longitude / 15.0).round() as i64 * 3600)
}

pub fn span(latitude: f64, longitude: f64, date: &str, end: Option<&str>) -> Option<(i64, i64)> {
    let day = |date: &str| NaiveDate::parse_from_str(date, "%Y-%m-%d").ok();
    let first = day(date)?;
    let last = end
        .and_then(day)
        .filter(|last| *last > first)
        .unwrap_or(first);
    let zone = FINDER.get_tz_name(longitude, latitude).parse().ok();
    Some((
        starts(zone, longitude, first),
        starts(zone, longitude, last.succ_opt()?),
    ))
}

#[cfg(test)]
#[path = "tests/zones.rs"]
mod tests;
