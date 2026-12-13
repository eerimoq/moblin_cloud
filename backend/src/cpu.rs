use std::collections::VecDeque;
use std::sync::Mutex;
use std::thread::available_parallelism;
use std::time::{Duration, Instant};

use cpu_time::ProcessTime;

pub struct Cpu {
    cores: usize,
    samples: Mutex<VecDeque<(Instant, Duration)>>,
}

impl Cpu {
    pub fn new() -> Self {
        Self {
            cores: available_parallelism().map_or(1, |cores| cores.get()),
            samples: Mutex::default(),
        }
    }

    pub fn cores(&self) -> usize {
        self.cores
    }

    pub async fn run(&self) {
        loop {
            if let Ok(used) = ProcessTime::try_now() {
                self.record(Instant::now(), used.as_duration());
            }
            tokio::time::sleep(Duration::from_secs(5)).await;
        }
    }

    fn record(&self, at: Instant, used: Duration) {
        let mut samples = self.samples.lock().unwrap();
        samples.push_back((at, used));
        while let Some(&(first, _)) = samples.front()
            && at.duration_since(first) > Duration::from_secs(60)
        {
            samples.pop_front();
        }
    }

    pub fn usage(&self) -> Option<f64> {
        let samples = self.samples.lock().unwrap();
        let (first_at, first_used) = *samples.front()?;
        let (last_at, last_used) = *samples.back()?;
        let elapsed = last_at.duration_since(first_at).as_secs_f64();
        if elapsed == 0.0 {
            return None;
        }
        let used = last_used.saturating_sub(first_used).as_secs_f64();
        Some(100.0 * used / elapsed / self.cores as f64)
    }
}

#[cfg(test)]
#[path = "tests/cpu.rs"]
mod tests;
