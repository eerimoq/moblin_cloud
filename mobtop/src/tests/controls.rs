use super::*;

#[test]
fn controls_match_the_backend_shapes() {
    assert_eq!(
        toggle("setTorch", true).body,
        json!({"setTorch": {"on": true}})
    );
    assert_eq!(select("setScene", "a").key, "setScene");
    assert_eq!(
        action("reloadBrowserWidgets").body,
        json!({"reloadBrowserWidgets": {}})
    );
    assert_eq!(
        filter("grayScale", false).body,
        json!({"setFilter": {"filter": {"grayScale": {}}, "on": false}})
    );
    assert_eq!(
        reaction("pizzaChef").body,
        json!({"triggerReaction": {"reaction": {"pizzaChef": {}}}})
    );
    assert_eq!(
        optional("setAutoSceneSwitcher", None).body,
        json!({"setAutoSceneSwitcher": {}})
    );
    assert_eq!(
        optional("setMoblinCloudWheelOfLuckWidget", Some("w")).body,
        json!({"setMoblinCloudWheelOfLuckWidget": {"id": "w"}})
    );
    let set = priority("c", 3, true);
    assert_eq!(set.key, "setSrtConnectionPriority:c");
    assert_eq!(
        set.body,
        json!({"setSrtConnectionPriority": {"id": "c", "priority": 3, "enabled": true}})
    );
    assert_eq!(macro_run("m", true).key, "stopMacro:m");
    assert_eq!(
        macro_run("m", false).body,
        json!({"startMacro": {"id": "m"}})
    );
    assert_eq!(message("hi").body, json!({"sendMessage": {"text": "hi"}}));
    let live = json!({
        "message": "LIVE",
        "background": {"red": 255, "green": 0, "blue": 0},
        "foreground": {"red": 255, "green": 255, "blue": 255},
    });
    assert_eq!(tally(0, None).key, "tally");
    assert_eq!(tally(0, None).body, json!({"showTally": live}));
    assert_eq!(tally(0, Some(&live)).body, json!({"hideTally": {}}));
    assert_eq!(tally(0, Some(&live)).key, "tally");
    assert_eq!(
        tally(1, Some(&live)).body["showTally"]["message"],
        "PREVIEW"
    );
    assert_eq!(shown_tally(&live), Some(0));
    assert_eq!(shown_tally(&tally(2, None).body["showTally"]), Some(2));
    let mut other = live.clone();
    other["background"]["blue"] = json!(1);
    assert_eq!(shown_tally(&other), None);
}

#[test]
fn states_are_read_like_the_web() {
    let state = json!({
        "filters": [{"grayScale": {}}, true, {"sepia": {}}, false, {"crt": {}}],
        "streaming": false,
    });
    let state = state.as_object().unwrap();
    assert!(filter_on(state, "grayScale"));
    assert!(!filter_on(state, "sepia"));
    assert!(!filter_on(state, "crt"));
    assert!(!filter_on(state, "movie"));
    assert!(go_live_disabled(state, false));
    assert!(!go_live_disabled(state, true));
    let live = json!({"streaming": true});
    assert!(!go_live_disabled(live.as_object().unwrap(), false));
    assert!(go_live_disabled(&Map::new(), true));
}
