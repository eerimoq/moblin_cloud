pub struct Effect {
    pub id: &'static str,
    pub name: &'static str,
    pub kind: &'static str,
}

pub const EFFECTS: [Effect; 13] = [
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
];

pub fn effect(id: &str) -> Option<&'static Effect> {
    EFFECTS.iter().find(|effect| effect.id == id)
}
