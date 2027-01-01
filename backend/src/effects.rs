pub struct Effect {
    pub id: &'static str,
    pub name: &'static str,
    pub kind: &'static str,
}

pub const EFFECTS: [Effect; 36] = [
    Effect {
        id: "fart",
        name: "Fart",
        kind: "sound",
    },
    Effect {
        id: "fart-2",
        name: "Fart 2",
        kind: "sound",
    },
    Effect {
        id: "bad-chili-fart",
        name: "Bad chili fart",
        kind: "sound",
    },
    Effect {
        id: "perfect-fart",
        name: "Perfect fart",
        kind: "sound",
    },
    Effect {
        id: "notification-2",
        name: "Notification 2",
        kind: "sound",
    },
    Effect {
        id: "boing",
        name: "Boing",
        kind: "sound",
    },
    Effect {
        id: "cash-register",
        name: "Cash register",
        kind: "sound",
    },
    Effect {
        id: "dingaling",
        name: "Dingaling",
        kind: "sound",
    },
    Effect {
        id: "level-up",
        name: "Level up",
        kind: "sound",
    },
    Effect {
        id: "notification",
        name: "Notification",
        kind: "sound",
    },
    Effect {
        id: "sfx-magic",
        name: "SFX magic",
        kind: "sound",
    },
    Effect {
        id: "whoosh",
        name: "Whoosh",
        kind: "sound",
    },
    Effect {
        id: "coin-dropping",
        name: "Coin dropping",
        kind: "sound",
    },
    Effect {
        id: "applause",
        name: "Applause",
        kind: "sound",
    },
    Effect {
        id: "cheering",
        name: "Cheering",
        kind: "sound",
    },
    Effect {
        id: "crowd-cheer",
        name: "Crowd cheer",
        kind: "sound",
    },
    Effect {
        id: "crowd-gasp",
        name: "Crowd gasp",
        kind: "sound",
    },
    Effect {
        id: "aww",
        name: "Aww",
        kind: "sound",
    },
    Effect {
        id: "boo",
        name: "Boo",
        kind: "sound",
    },
    Effect {
        id: "tada",
        name: "Tada",
        kind: "sound",
    },
    Effect {
        id: "fanfare",
        name: "Fanfare",
        kind: "sound",
    },
    Effect {
        id: "sad-trombone",
        name: "Sad trombone",
        kind: "sound",
    },
    Effect {
        id: "drum-roll",
        name: "Drum roll",
        kind: "sound",
    },
    Effect {
        id: "rimshot",
        name: "Rimshot",
        kind: "sound",
    },
    Effect {
        id: "airhorn",
        name: "Airhorn",
        kind: "sound",
    },
    Effect {
        id: "referee-whistle",
        name: "Referee whistle",
        kind: "sound",
    },
    Effect {
        id: "wolf-whistle",
        name: "Wolf whistle",
        kind: "sound",
    },
    Effect {
        id: "boxing-bell",
        name: "Boxing bell",
        kind: "sound",
    },
    Effect {
        id: "crickets",
        name: "Crickets",
        kind: "sound",
    },
    Effect {
        id: "heartbeat",
        name: "Heartbeat",
        kind: "sound",
    },
    Effect {
        id: "glass-shattering",
        name: "Glass shattering",
        kind: "sound",
    },
    Effect {
        id: "splash",
        name: "Splash",
        kind: "sound",
    },
    Effect {
        id: "burp",
        name: "Burp",
        kind: "sound",
    },
    Effect {
        id: "rooster",
        name: "Rooster",
        kind: "sound",
    },
    Effect {
        id: "cow-moo",
        name: "Cow moo",
        kind: "sound",
    },
    Effect {
        id: "sheep",
        name: "Sheep",
        kind: "sound",
    },
];

pub fn effect(id: &str) -> Option<&'static Effect> {
    EFFECTS.iter().find(|effect| effect.id == id)
}
