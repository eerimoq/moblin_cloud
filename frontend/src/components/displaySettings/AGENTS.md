# Display settings

A copy of Moblin's Settings > Display (everything under `Settings/Display/`) in the phone replica's Settings panel. `scripts/moblin_ports.json` says what each file ports; see `just moblin-drift` in the root `AGENTS.md`.

- The page edits Moblin's `SettingsDisplay` as it stores it, as a local draft (`store.ts`, on `../settingsStore.ts`) that syncs like the chat settings. `updateDisplay` takes the whole display and Moblin applies each changed field with the side effects of its own views.
- Moblin answers `error` for what its views would not do, which the backend turns into 409 and the store answers by taking Moblin's display: a quick button added, removed or of another type, a page outside 1 to 5, disabling a button that is on, a network interface added or with another interface name, an id used twice and a video position outside 0 to 1.
- The quick buttons are Moblin's own list, one per type and matched by it since they have no id, so they are only ever changed, and `buttons` always holds every one of them. Their order is their position in the control bar, and a page lists them last first, like Moblin.
- A button is named by its type (`quickButtonName`, Moblin's `toString()`), since the name is not sent. A type this copy does not know is shown as it is.
- Moblin does not say which buttons are on, except the few the device's state tells (`quickButtonIsOn`). Only those have their Enabled toggle disabled while on, like in Moblin; for the others Moblin refuses.
- Moblin adds a network interface when it sees one, so a removed one comes back the next time it is connected.
- Moblin keeps its own values of what this page does not show, whatever the request says: the control bar's background crop and opacity, the stealth mode's toggles and which of the stored buttons are on.
- `normalizeDisplay` fills missing keys with Moblin's decode defaults and keeps any field it does not know, so a newer Moblin's settings survive an update.
- The auto rotate and portrait sections are shown for a Mac too, where Moblin hides them, since the protocol does not say what Moblin runs on.
- Assistants with only `view` access read the display but change nothing. Nothing in it is a secret, so there is no `secrets` flag.

Left out on purpose:

- The control bar's background image and the stealth mode's image, which are pictures picked on the phone. No large files go through the remote control.
- A button's position within its page and the filter of the buttons list.
