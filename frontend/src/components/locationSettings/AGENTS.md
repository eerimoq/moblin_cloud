# Location settings

A copy of Moblin's Settings > Location (`Settings/Location/`) in the phone replica's Settings panel. `scripts/moblin_ports.json` says what each file ports; see `just moblin-drift` in the root `AGENTS.md`.

- The privacy regions say where the streamer is, often their home, so Moblin treats them as a secret: without the `secrets` right it sends an empty list and keeps its own on an update, and the page shows them as hidden. Never give them to the AI apps.
- A privacy region is what its map shows, as in Moblin: moving or zooming the map sets the centre and the spans to the visible area, so a region only changes when the streamer moves its map, never when the map is fitted or resized. A new one starts as Moblin's without a known location, since the dashboard does not know where the phone is.
- The maps ask OpenStreetMap's tile servers, or `mapTilesUrl`, for the tiles of a region from the browser that opened the page. `PrivacyRegionMap` is lazy so Leaflet is only loaded when there is a region to show.
- The page edits Moblin's `SettingsLocation` as it stores it, as a local draft (`store.ts`, on `../settingsStore.ts`) that syncs like the chat settings. `updateLocation` takes the whole location and Moblin only applies enabled, the desired accuracy, the distance filter, reset when going live and, with secrets, the privacy regions.
- The desired accuracy and the distance filter are Swift enums without raw values, so they are sent as an object with the case as its only key (`enumCase`, `enumCaseName`).
- The counted distances and altitudes come with the location but are Moblin's own: it ignores them in an update, and `resetLocationData` is the only way to change them. The page does not show them, and they are not fetched again after a reset.
- `normalizeLocation` fills missing keys with Moblin's decode defaults and keeps any field it does not know, so a newer Moblin's settings survive an update.
- Assistants with only `view` access read the location settings but change and reset nothing.

Left out on purpose:

- The warning that iOS denies Moblin the location, which the protocol does not say.
- The shortcut to the stream's RealtimeIRL settings, which is a stream setting.
