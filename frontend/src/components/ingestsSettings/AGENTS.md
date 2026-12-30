# Ingests settings

A copy of Moblin's Settings > Ingests (`Settings/Ingests/`) in the phone replica's Settings panel. `scripts/moblin_ports.json` says what each file ports; see `just moblin-drift` in the root `AGENTS.md`.

- Moblin keeps each server and client as a setting of its own. `RemoteControlIngests` gathers them for the protocol, so there is one request for all of them and Moblin checks them together: the SRT, SRTLA (and the port after it), RIST and per-stream SRT ports are all UDP and may not clash.
- The page edits them as a local draft (`store.ts`, on `../settingsStore.ts`) that syncs like the chat settings. `updateIngests` takes all of them and Moblin only touches the ones that changed.
- Moblin restarts an enabled server when anything in it changes, even a name, which disconnects its cameras. The page therefore locks an enabled server's fields like Moblin's own views do, but the protocol allows the change and an AI app can make it.
- The stream keys, the stream ids and the clients' URLs are secrets. Without the `secrets` right Moblin sends the keys and ids empty and only the scheme of a URL, and keeps its own on an update. A new server stream then gets a key Moblin makes up, but a new client stream is refused, so its Create button is hidden.
- `mobcamClient` is null unless Moblin runs on a Mac. It must be sent back as null then, or Moblin refuses the update.
- The publish URLs are made from the addresses in the editor options' `webRemote`, which are the WiFi and Ethernet ones, and the personal hotspot's fixed address, which is always listed since the protocol does not say if the hotspot is on.
- `normalizeIngests` fills missing keys with Moblin's decode defaults and keeps any field it does not know, so a newer Moblin's settings survive an update.

Left out on purpose:

- Whether a camera is connected to a stream, which the protocol does not say.
- The publish URLs' QR codes and the WiFi Aware settings, which are for a device next to the phone.
