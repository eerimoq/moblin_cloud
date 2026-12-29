use std::collections::BTreeMap;
use std::sync::Mutex;

use serde::Serialize;

#[derive(Default)]
pub struct ToolCalls {
    stats: Mutex<ToolCallStats>,
}

#[derive(Serialize, Clone, Debug, Default, PartialEq)]
pub struct ToolCallStats {
    pub done: u64,
    pub failed: BTreeMap<&'static str, u64>,
}

impl ToolCalls {
    pub fn done(&self) {
        self.stats.lock().unwrap().done += 1;
    }

    pub fn failed(&self, reason: &'static str) {
        *self.stats.lock().unwrap().failed.entry(reason).or_default() += 1;
    }

    pub fn stats(&self) -> ToolCallStats {
        self.stats.lock().unwrap().clone()
    }
}
