use std::fs;
use std::io;

use rlimit::Resource;
use serde::Serialize;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Limits {
    open_files: Option<usize>,
    open_files_limit: Option<u64>,
    open_files_hard_limit: Option<u64>,
    memory_limit: Option<u64>,
    tasks: Option<u64>,
    tasks_limit: Option<u64>,
}

impl Limits {
    pub fn now() -> Self {
        let (soft, hard) = match Resource::NOFILE.get() {
            Ok((soft, hard)) => (limited(soft), limited(hard)),
            Err(_) => (None, None),
        };
        Self {
            open_files: open_files(),
            open_files_limit: soft,
            open_files_hard_limit: hard,
            memory_limit: control_group("memory.max").or_else(|| {
                fs::read_to_string("/proc/meminfo")
                    .ok()
                    .and_then(|text| machine_memory(&text))
            }),
            tasks: control_group("pids.current"),
            tasks_limit: control_group("pids.max"),
        }
    }
}

pub fn raise_open_files() -> io::Result<u64> {
    rlimit::increase_nofile_limit(u64::MAX)
}

fn limited(limit: u64) -> Option<u64> {
    (limit != rlimit::INFINITY).then_some(limit)
}

fn open_files() -> Option<usize> {
    Some(fs::read_dir("/dev/fd").ok()?.count().saturating_sub(1))
}

fn control_group(file: &str) -> Option<u64> {
    fs::read_to_string(format!("/sys/fs/cgroup/{file}"))
        .ok()?
        .trim()
        .parse()
        .ok()
}

fn machine_memory(meminfo: &str) -> Option<u64> {
    let kilobytes: u64 = meminfo
        .lines()
        .find_map(|line| line.strip_prefix("MemTotal:"))?
        .trim()
        .strip_suffix("kB")?
        .trim()
        .parse()
        .ok()?;
    Some(kilobytes * 1024)
}

#[cfg(test)]
#[path = "tests/limits.rs"]
mod tests;
