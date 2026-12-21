use super::*;

#[test]
fn open_files_are_counted_and_within_their_limit() {
    let limits = Limits::now();
    let open = limits.open_files.unwrap();
    assert!(open >= 3);
    assert!(
        limits
            .open_files_limit
            .is_none_or(|limit| open as u64 <= limit)
    );
}

#[test]
fn an_unlimited_resource_has_no_limit() {
    assert_eq!(limited(1024), Some(1024));
    assert_eq!(limited(rlimit::INFINITY), None);
}

#[test]
fn machine_memory_is_the_total_in_bytes() {
    let meminfo = "MemTotal:        4018116 kB\nMemFree:          213560 kB\n";
    assert_eq!(machine_memory(meminfo), Some(4114550784));
    assert_eq!(machine_memory("MemFree:          213560 kB\n"), None);
}
