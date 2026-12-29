# Camera settings

A copy of Moblin's Settings > Camera (everything under `Settings/Camera/`) in the phone replica's Settings panel. `scripts/moblin_ports.json` says what each file ports; see `just moblin-drift` in the root `AGENTS.md`.

- The page edits Moblin's `SettingsCamera` as it stores it, as a local draft (`store.ts`, on `../settingsStore.ts`) that syncs like the chat settings. `updateCamera` takes the whole camera and Moblin applies each changed field with the side effects of its own views.
- Moblin answers `error` for what its views would not do, which the backend turns into 409 and the store answers by taking Moblin's camera: a zoom speed outside 1 to 10, a camera left without a zoom preset, a preset or camera switching zoom the camera can't do, an id used twice, a video stabilization or color space the phone does not have, a new color space while live or recording, a LUT added and an Apple Log LUT that is not there.
- The protocol does not say what the phone can do. The zoom range is only known for the camera in use (`zoomXRange`, from the status), so only that camera's presets are checked here, and every color space and video stabilization is offered. Moblin refuses the rest.
- A zoom preset is named by its zoom (`zoomPresetName`, like Moblin), so the name is set with it here and Moblin ignores the name sent.
- A LUT is a file on the phone, so one is renamed and deleted but never added. Deleting it removes the file for good.
- Moblin keeps its own values of what this page does not show, whatever the request says: the bundled LUTs and which LUTs the LUTs quick button has turned on.
- `normalizeCamera` fills missing keys with Moblin's decode defaults and keeps any field it does not know, so a newer Moblin's settings survive an update.
- The Apple Log LUT page is always shown, where Moblin hides it on a phone without Apple Log.
- Assistants with only `view` access read the camera but change nothing. Nothing in it is a secret, so there is no `secrets` flag.

Left out on purpose:

- Adding LUTs and a LUT's picture: no large files go through the remote control.
- The shortcut to the stream's video settings and the selfie stick warning, which are about other settings.
