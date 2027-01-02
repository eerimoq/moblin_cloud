# AGENTS.md

This file provides guidance to coding agents when working with code in this repository.

## What this is

Moblin Cloud (cloud.moblin.app): the streamers' tip pages, where viewers tip them and spin their
wheel of luck, the dashboard where they manage them, and the connection to their Moblin devices.
The landing page for Moblin (moblin.app) is its own repository, `moblin_website`.

- `frontend/` — a static site (SolidJS + TypeScript + Tailwind v4 + Vite), deployed to GitHub Pages.
- `backend/` — a small Rust (axum) service deployed at `https://cloud-api.moblin.app` as a Docker image. It serves the pages, the dashboard and Moblin's Moblin Cloud WebSocket.
- `deploy/` — runs a copy of the frontend and backend on one server with Docker Compose, from the images the deploy workflow publishes on every tag; see its README.

## Where the details are

Read the file for the part you are working on before changing it:

- `frontend/AGENTS.md` — the frontend's tests, build, pages, travels maps and rules.
- `frontend/src/components/sceneEditor/AGENTS.md` — the scene editor.
- `frontend/src/components/streamSettings/AGENTS.md` — the stream settings.
- `frontend/src/components/chatSettings/AGENTS.md` — the chat settings.
- `frontend/src/components/audioSettings/AGENTS.md` — the audio settings.
- `frontend/src/components/displaySettings/AGENTS.md` — the display settings.
- `frontend/src/components/cameraSettings/AGENTS.md` — the camera settings.
- `frontend/src/components/locationSettings/AGENTS.md` — the location settings.
- `frontend/src/components/ingestsSettings/AGENTS.md` — the ingests.
- `frontend/src/components/macrosSettings/AGENTS.md` — the macros settings.
- `backend/AGENTS.md` — the backend's payments, deliveries, Moblin sessions, sign in, places and running a single test.
- `backend/src/api/AGENTS.md` — the routes and who may call them.
- `tests/AGENTS.md` — `just system-test [pattern]` and the fakes.
- `deploy/AGENTS.md` — what routing and backups have to keep.

## Commands

All checks are driven by the `justfile` at the repo root:

```
just style          # oxfmt (frontend) + cargo fmt (backend)
just style-check
just lint           # oxlint --deny-warnings + cargo clippy --all-targets -D warnings (backend)
just spell-check    # codespell, configured in .codespellrc
just test           # vitest (frontend) + cargo test (backend)
```

CI runs these, with `just style-check` instead of `just style`. It runs neither `npm run build` nor `just system-test`, so a passing CI says nothing about the frontend's type errors or the system tests.

`just dev` starts the backend, the frontend, signs in as `admin` on the fake Twitch and runs the fake Moblin. `just dev kick` picks the fake sign in platforms (`twitch,kick,google` by default, `just dev ""` none). The development recipes are in the `dev` group of `just --list`. In two terminals instead:

```
just dev-backend    # starts the fake Twitch, Kick and Google, then cargo run with backend/database.sqlite and backend/database.storage
just dev-frontend   # vite dev server; proxies /api -> localhost:8080
```

`just dev-frontend production` proxies `/api` to the production backend instead, to see a frontend change with real data. Production sends a sign in back to cloud.moblin.app, so the dev server signs in like a program on the streamer's machine instead: it starts it with its own port and a challenge and trades the code production sends to `127.0.0.1:<port>` for the session. Linking an identity and a viewer's sign in still end on cloud.moblin.app.

The `dev` recipes are thin wrappers around `scripts/dev.py`. They run the fakes in their own process and start the backend and the frontend each in a new session, killing the whole process group on exit: killing only `cargo run` or `npm` leaves the backend or vite running.

`just moblin-drift` (needs Moblin checked out at `../moblin`) lists, per port, the Moblin commits on `main` (`--ref` for another branch) not yet ported; `--diff` shows the Swift diffs and `--mark <file>...` marks files as ported. Only mark a file once its Swift changes are ported, never to silence the script's errors about missing files or commits. `scripts/moblin_ports.json` maps each scene editor, stream settings, chat settings, audio settings, display settings, camera settings, location settings, ingests and macros settings file, the backend's `remote_control.rs` and the fake Moblin to the Swift they port, so a new file in either needs an entry. A port with its own `branch` is compared with that Moblin branch instead of the default one.

## Rules across the projects

- Moblin's remote control messages are a contract with the Moblin iOS app and must match `Moblin/RemoteControl/RemoteControl.swift`; changing them requires an app change too.
- The WebSocket, Twitch, Kick and Google callback and PayPal webhook paths are registered outside this repo (in Moblin and in Twitch's, Kick's, Google's and PayPal's consoles) and must not be renamed. `GET /pages/addresses` is a contract with the Moblin website's backend, which reads each page's `url`, `name` (the display name, or the handle without one) and `verified`.
- Tables are created with `CREATE TABLE IF NOT EXISTS`, which never changes an existing table, so a column added to one needs a step in `migrate` (`backend/src/database.rs`).
- Nothing is polled: what changes on the backend is pushed as server-sent events. The exception is the map pages asking for the live streams again every 5 minutes, since a stream starts and ends during a visit and the map pages follow no changes.
- There is no fake logic in the backend: the fakes are in `tests/utils/`, and the options pointing the backend at them and shortening its timers are for local development and the system tests only.
- Viewer-facing backend errors are full sentences the page shows as they are, and stay English like the Terms and admin pages.
- An assistant must never get a streamer's Moblin Cloud key or payment details.
- An AI app must never get them either, nor a stream's whereabouts, or a way to pay, refund, or change the account, its assistants or its apps, whoever connected it. The one way it sees where a stream is, is a picture of it, which only an app with the preview permission gets. The secrets in Moblin's settings, like stream keys, only reach an app with the secrets permission. What it may do is in `backend/src/api/AGENTS.md`.
- `/mcp`, `/oauth/*` and `/.well-known/oauth-*` are known to every connected AI app and must not be renamed.
- The `mediaShare` tip kind, the `mediaShare` event and the `setTipsMediaShareWidget` and `skipMediaShare` requests need a Moblin that has them. An older Moblin never sends the `mediaShare` event, so its page takes no videos.
- The `getChat` and `updateChat` requests need a Moblin that has them. An older Moblin does not know them, so its chat settings can't be opened.
- The `getAudio`, `updateAudio` and `patchAudio` requests need a Moblin that has them. An older Moblin does not know them, so its audio settings can't be opened and an AI app can't read or change them.
- The `getDisplay`, `updateDisplay` and `patchDisplay` requests need a Moblin that has them. An older Moblin does not know them, so its display settings can't be opened and an AI app can't read or change them. A quick button has no id and is matched by its type. The first test builds with these requests gave them UUIDs, which `updateDisplay` must send back to them, so the dashboard keeps an id it gets, and they refuse an AI app's change to the buttons without it.
- The `getCamera`, `updateCamera` and `patchCamera` requests need a Moblin that has them. An older Moblin does not know them, so its camera settings can't be opened and an AI app can't read or change them.
- The `getLocation`, `updateLocation`, `patchLocation` and `resetLocationData` requests need a Moblin that has them. An older Moblin does not know them, so its location settings can't be opened and an AI app can't read or change them. Its privacy regions say where the streamer is, so Moblin only sends and takes them with the `secrets` flag, which is never set for an AI app's location requests, whatever its permissions. That Moblin is also the first whose patches can change a setting that is an enum case, like a stream's adaptive bitrate algorithm.
- The `getIngests`, `updateIngests` and `patchIngests` requests need a Moblin that has them. An older Moblin does not know them, so its ingests can't be opened and an AI app can't read or change them.
- The `getMacros`, `createMacro`, `updateMacro`, `deleteMacro` and `setMacrosOrder` requests and the editor options' `djiDevices` need a Moblin that has them. An older Moblin does not know them, so its macros settings can't be opened, and its macros can only be run and stopped. A Moblin with `getMacros` but from before the per-macro requests opens them and refuses every change, since the `updateMacros` it had is no longer sent.
- The `patchScene`, `patchWidget`, `patchStream`, `patchChat` and `patchMacro` requests need a Moblin that has them. Only the AI apps send them, so an older Moblin refuses every change an AI app makes to its scenes, widgets, streams, macros and chat settings. The dashboard still sends the update requests, and moves to patches once a Moblin with them is released.
- The `message` of an `error` result, which says why, needs a Moblin that has it. An older Moblin only answers that there was an error.
- The `platformAction` request needs a Moblin that has it, and each of its actions a Moblin that has that action. An older Moblin answers `unknownRequest`, so an AI app is told that Moblin is too old. Moblin does the action with its current stream's login on the platform. A new action on Twitch or Kick is a new action there, not a new request.
- An AI app must only moderate viewers with the moderate permission, and an assistant never through Moblin Cloud, since they would do it as the streamer. A viewer's text an AI follows could otherwise make someone a moderator.
- The `setTorch` request's `level` and the state's `torchLevel` need a Moblin that has them. An older Moblin ignores `level` and answers that it is done, but it never sends `torchLevel`, so its phone replica has no torch brightness slider and an AI app can tell.
- An effect is sent to Moblin as its sound's name, which must be the name of one of Moblin's bundled sounds. A Moblin without that sound plays nothing and tells nobody, so a viewer's tip for it is lost: only add a sound once a Moblin with it is released.
- The `live` event needs a Moblin and a backend that both have it. An older backend ignores it, and an older Moblin never sends it, so its places are only live through the Twitch check of the premium accounts. It only says that Moblin streams, never where the streamer is.
- Moblin asks the backend too: a `request` from Moblin is answered with a `response` to Moblin, the same envelopes as the other way, with their own request and response types (`getPlaces`, `createPlace`, `updatePlace`, `deletePlace`). They need a Moblin and a backend that both have them: an older Moblin never asks, and an older backend never answers, so Moblin gives up after 10 seconds.
- A tag publishes the Docker images and a push to main deploys the frontend, so never create a tag or dispatch a deploy workflow to test a change.

## Conventions

- Do not write comments or docstrings.
- Magic numbers are fine, and often preferred, when used in a single place. Only name a literal when the same value is used in more than one place.
- Rust edition 2024 (let-chains are used). Clippy warnings are errors in CI.
- Rust unit tests are never inline: a module's `tests` module is `tests/<module>.rs` in the module's directory, declared with `#[path]` (relative to the declaring file's directory, so `api.rs` writes `api/tests/...`), and a type's test-only helpers are an `impl` block in there, not `#[cfg(test)]` items in the module. A file loaded through `#[path]` owns its directory, so its own submodules are its siblings.
- Only write in the `AGENTS.md` files what the code can't tell: rules, contracts, pitfalls and the reasons behind them, not routes, layouts or how a feature behaves.

## Reporting

- Never mention styling or formatting changes (oxfmt, cargo fmt output) in summaries, reviews or commit messages.
- Say when a flow only ran against the fakes: that does not verify the real sign in, payment or Moblin.
