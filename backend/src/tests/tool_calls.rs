use super::*;

fn tool(name: &str, kind: Option<&str>, done: u64, failed: &[(&'static str, u64)]) -> ToolStats {
    ToolStats {
        name: name.to_string(),
        kind: kind.map(str::to_string),
        done,
        failed: failed.iter().copied().collect(),
    }
}

#[test]
fn nothing_is_counted_at_first() {
    assert_eq!(ToolCalls::default().stats(), ToolCallStats::default());
}

#[test]
fn calls_are_counted_per_tool_and_kind_with_the_most_called_first() {
    let calls = ToolCalls::default();
    calls.done("list_pages", None);
    calls.done("get_settings", Some("chat"));
    calls.done("get_settings", Some("chat"));
    calls.failed("get_settings", Some("chat"), "offline");
    calls.done("get_settings", Some("audio"));
    calls.failed("get_settings", None, "invalid-arguments");
    calls.failed("get_settings", None, "invalid-arguments");
    calls.failed("get_settings", None, "offline");
    calls.failed("other", None, "not-found");
    assert_eq!(
        calls.stats(),
        ToolCallStats {
            done: 4,
            failed: [("invalid-arguments", 2), ("not-found", 1), ("offline", 2)].into(),
            tools: vec![
                tool(
                    "get_settings",
                    None,
                    0,
                    &[("invalid-arguments", 2), ("offline", 1)]
                ),
                tool("get_settings", Some("chat"), 2, &[("offline", 1)]),
                tool("get_settings", Some("audio"), 1, &[]),
                tool("list_pages", None, 1, &[]),
                tool("other", None, 0, &[("not-found", 1)]),
            ],
        }
    );
}

#[test]
fn a_tool_without_a_kind_has_none_in_the_json() {
    let calls = ToolCalls::default();
    calls.done("list_pages", None);
    calls.failed("select", Some("scene"), "offline");
    assert_eq!(
        serde_json::to_value(calls.stats()).unwrap(),
        serde_json::json!({
            "done": 1,
            "failed": {"offline": 1},
            "tools": [
                {"name": "list_pages", "done": 1, "failed": {}},
                {"name": "select", "kind": "scene", "done": 0, "failed": {"offline": 1}},
            ],
        })
    );
}
