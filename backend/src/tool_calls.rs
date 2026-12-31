use std::collections::BTreeMap;
use std::sync::Mutex;

use serde::Serialize;

type Failures = BTreeMap<&'static str, u64>;

type Tools = BTreeMap<(String, Option<String>), (u64, Failures)>;

#[derive(Default)]
pub struct ToolCalls {
    tools: Mutex<Tools>,
}

#[derive(Serialize, Clone, Debug, Default, PartialEq)]
pub struct ToolStats {
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub kind: Option<String>,
    pub done: u64,
    pub failed: Failures,
}

#[derive(Serialize, Clone, Debug, Default, PartialEq)]
pub struct ToolCallStats {
    pub done: u64,
    pub failed: Failures,
    pub tools: Vec<ToolStats>,
}

impl ToolCalls {
    pub fn done(&self, name: &str, kind: Option<&str>) {
        self.count(name, kind, |counts| counts.0 += 1);
    }

    pub fn failed(&self, name: &str, kind: Option<&str>, reason: &'static str) {
        self.count(name, kind, |counts| {
            *counts.1.entry(reason).or_default() += 1
        });
    }

    fn count(&self, name: &str, kind: Option<&str>, add: impl FnOnce(&mut (u64, Failures))) {
        add(self
            .tools
            .lock()
            .unwrap()
            .entry((name.to_string(), kind.map(str::to_string)))
            .or_default());
    }

    pub fn stats(&self) -> ToolCallStats {
        let mut stats = ToolCallStats::default();
        for ((name, kind), (done, failed)) in self.tools.lock().unwrap().iter() {
            stats.done += done;
            for (reason, count) in failed {
                *stats.failed.entry(reason).or_default() += count;
            }
            stats.tools.push(ToolStats {
                name: name.clone(),
                kind: kind.clone(),
                done: *done,
                failed: failed.clone(),
            });
        }
        let calls = |tool: &ToolStats| tool.done + tool.failed.values().sum::<u64>();
        stats
            .tools
            .sort_by_key(|tool| std::cmp::Reverse(calls(tool)));
        stats
    }
}

#[cfg(test)]
#[path = "tests/tool_calls.rs"]
mod tests;
