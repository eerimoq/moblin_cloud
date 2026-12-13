use super::*;

impl Cpu {
    fn with_cores(cores: usize) -> Self {
        Self {
            cores,
            samples: Mutex::default(),
        }
    }
}

#[test]
fn no_usage_before_two_samples() {
    let cpu = Cpu::with_cores(2);
    assert_eq!(cpu.usage(), None);
    cpu.record(Instant::now(), Duration::from_secs(3));
    assert_eq!(cpu.usage(), None);
}

#[test]
fn usage_is_a_share_of_all_cores() {
    let cpu = Cpu::with_cores(4);
    let start = Instant::now();
    cpu.record(start, Duration::from_secs(10));
    cpu.record(start + Duration::from_secs(10), Duration::from_secs(12));
    assert_eq!(cpu.usage(), Some(5.0));
}

#[test]
fn samples_older_than_a_minute_are_dropped() {
    let cpu = Cpu::with_cores(1);
    let start = Instant::now();
    cpu.record(start, Duration::from_secs(0));
    cpu.record(start + Duration::from_secs(30), Duration::from_secs(30));
    cpu.record(start + Duration::from_secs(70), Duration::from_secs(34));
    assert_eq!(cpu.samples.lock().unwrap().len(), 2);
    assert_eq!(cpu.usage(), Some(10.0));
}
