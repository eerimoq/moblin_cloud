# Frontend

## Commands

- Build: `npm run build` (runs `tsc --noEmit` first, so type errors fail the build).
- One test file: `npx vitest run src/data/sceneResolver.test.ts`.

Tests are Vitest in Node, `src/**/*.test.ts`, for the pure code in `src/data/` and the scene editor and stream settings stores, which run against a fake `request`. `vitest.config.ts` resolves Solid's browser build, since its server build writes at once and its `flush` does nothing, so a test calls `flush()` before reading what it just wrote, like the app has to wait for it. It is apart from `vite.config.ts` so the Solid plugin's jsdom is not needed, and `src/testSetup.ts` stubs what `i18n.ts` and `links.ts` touch, so `t()` answers English. The scene editor's tests are Moblin's `SceneEditorGeometrySuite` and `SceneResolverSuite` ported case by case.

## Pages

- Multi-page, no router. Adding a page takes three things: the HTML file, its `src/*.tsx` entry and the `rollupOptions.input` line in `vite.config.ts`. The HTML also needs `<script src="/config.js"></script>` before its module.
- Sub pages live in a directory so GitHub Pages serves clean URLs like `/account/`.
- `404.html` is what GitHub Pages serves for unknown paths, so it renders the addresses with a variable part: `/twitch/<login>`, `/kick/<login>`, their `/travels`, `/<account name>` with its `/tip` and `/travels`, `/dashboard/<platform>/<login>`, `/device/<page id>/<device id>` and `/monitor/<page id>`. The dev server has the same rewrite in `vite.config.ts`.
- An account name is one path segment at the root, so any unknown one of 3 to 25 letters, digits and underscores is rendered as a streamer's overview, which says so when no account has that name. A new top-level page or directory under `public/` therefore needs its name in the backend's `RESERVED_HANDLES` before it is deployed, or an account could already have it.
- `/<account name>` is the streamer's overview (`pages/Streamer.tsx`), with the tip page under `/tip`. `/twitch/<login>` and `/kick/<login>` stay the tip page itself, since those are the links streamers have already shared. `GET /pages/addresses` hands the Moblin website the overview's address. Every account has a name, so the dashboard only shows the overview's address (`namedPaths`). The viewer pages still take a profile without one (`streamerPaths`), which a page deployed before its backend can get.
- The viewer pages name the streamer with `shownStreamer`, which is the profile's `name` with the avatar and login of the address' platform. It falls back to that channel's name, which a page deployed before its backend gets.
- The overview loads once and does not follow changes, like the map pages, and only shows what the public routes already answer.
- The dashboard is at `/`. `dashboard/index.html` stays for the backend's sign in, PayPal and Stripe redirects and old links. An assisted streamer's dashboard stays under `/dashboard/<platform>/<login>`, since `/<platform>/<login>` is their tip page.
- Dashboard, Monitor, Admin, Account, Connect and the devices are one page (`SignedIn` in `pages/Dashboard.tsx`) switched in place with `history.pushState`. Sentinels like `monitorPage` and `adminPage` are values no `streamerId` can be.
- A link token is only posted with the session stored on that browser, so a link always lands on the account signed in there.
- The Connect code is always typed, never taken from the address, so a link someone sends can't fill it in. `src/dashboard.tsx` marks a visit to `/connect/` in `sessionStorage`, since signing in loses the address.

## Rules

- Keep the options in `config.js` aligned across the config type, `runtime-config.sh`, `vite.config.ts`, Compose, `.env.example` and the deployment docs. `public/config.js` only sets `backendUrl`, and the Deploy frontend workflow only that and the map tiles from the repository's variables, so every other option has to be optional and an empty one has to mean unset. `runtime-config.sh` does not escape them. Everything in it is public, so never put credentials there.
- Landing-page selection and instance naming are presentation only. Do not let them change provider availability, authorization or device protocols. Keep the original page as the default.

- The base path is dynamic: `/` when `public/CNAME` exists and `/moblin_cloud/` otherwise. Anything referencing a file under `public/` must go through `asset()` in `src/asset.ts`; never hardcode a leading slash in a src attribute.
- Content lives in `src/data/`, not in components: URLs in `links.ts`, effects, Moblin's settings and the remote control types in their own files.
- Backend access goes through `data/backend.ts`. The backend is configured at deploy time, not build time: `backendUrl` in `public/config.js`, which the Deploy frontend workflow overwrites in `dist/` since GitHub Pages can't proxy `/api`. The Docker image replaces the whole file with `runtime-config.sh` when it starts, so a change to `public/config.js` does not reach a copy.
- Server-sent events are read with `subscribe` in `src/sse.ts`, with `fetch` and the bearer session. Change streams only name what changed (`subscribeChanges`) and refetch through the normal GET routes, also when the stream reopens, since events may have been missed while it was closed.
- Theming is Tailwind v4 `@theme` tokens in `src/index.css`. Dark is the default; light overrides the same names. Use the tokens, not raw colors. The `--color-phone-*` and `--color-cushion-*` tokens are the same in both themes, and the `--color-chart-*` ones are validated for both.
- Icons are inline stroke SVGs in `components/Icon.tsx` keyed by `IconName`; platform logos on a colored disc are `BrandIcon`.
- Sign in platforms and payment providers come from `GET /config` (`signInPlatforms` and `paymentProviders` in `data/account.ts`). Sign in offers none until it answers, so an unconfigured one never flashes, and both when it fails. An assistant's `settings` say neither provider is configured, so texts use `paymentProviders`. The admin page goes by its stats' `integrations`.

## Localization

- Wrap every user-visible English string in `t("...")` (placeholders like `{name}` from the second argument) or `tRich("...", { link: <a>...</a> })` for sentences with elements in them.
- The English string is the key and `scripts/translate.py` finds them with a regex, so the first argument must be a double-quoted literal (or literals joined with `+`), never a variable. It also picks up the `<title>` of every HTML entry.
- Run `just machine-translate` after adding or changing strings. Strings without a translation show in English.
- Only the chosen language's `src/locales/<code>.json` is loaded, with top-level await, so `t()` works at module level in `src/data/`.
- The Terms page and the admin page stay English.
- The version history's entries in `src/data/versions.ts` stay English, newest first. Only the page around them is translated.

## Phone replica

- `MoblinScreen` is a replica of Moblin's landscape UI, drawn at Moblin's point sizes on an 852×393 screen and scaled, built only from what the remote control protocol gives: the device's `state`, `status` and `settings`. There is no chat, and Moblin's other settings are its defaults.
- The quick buttons are the replica's own fixed list (`quickButtons`), since the protocol does not say which buttons the phone shows.
- The preview stream is only opened while it is shown, to save the device's traffic.
- The YouTube shorts in `data/featureVideos.ts` are Moblin's `FeatureVideos.swift`, shown where Moblin's views show them, and their thumbnails are Moblin's bundled ones, copied into `public/feature-videos/`, so a new short needs both. A short on a Moblin settings page the replica does not have is only in Help and support.

## Travels

- The map is OpenStreetMap's: its tiles from its own servers unless `mapTilesUrl` names other tiles, drawn by Leaflet. Nothing of the map is bundled, so without those servers there is no map.
- The dashboard's place search asks OpenStreetMap's Nominatim from the streamer's browser, never a viewer's. Its usage policy forbids searching while typing and more than a request a second, so it only searches when the form is sent and never while a search is running, and the results credit OpenStreetMap. A new place's country tag comes from the search result, or from one Nominatim reverse lookup when the pin is put down or moved, at most one a second. The tag is the English name of the country code, never Nominatim's own name, so it is the same in every language and matches across streamers. Only a new place gets it, and one the streamer removed is not added again.
- Besides the tiles, a viewer's browser only reaches the hosts the streamer linked, when a place is opened: YouTube's and Twitch's players and the hosts of linked images. The one exception is a map showing places as pictures, which loads each place's picture as it scrolls into view, and over a pin that is hovered. A hovered pin on the shared map also loads its streamer's avatar, from Twitch's or Kick's image host. On the shared map those are the latest places of every streamer in the tiles in view, so a viewer reaches hosts any streamer linked. A place's picture is its own link to an image, which the streamer gives besides the links, never a linked image or a video's, since that would have to be built from the link. An opened place shows it with the linked images, once when it is linked too. `Pin` has a `picture` of its own, shown on the map, so the dashboard's and the overview's maps, which show none, take it off the places they pass. A page deployed before its backend gets places without `picture`, and `placePicture` then falls back to the first linked image, which is what that backend shows on the shared map. The place editor suggests thumbnails of linked YouTube videos and Twitch clips to the streamer as the picture, so a viewer then reaches YouTube's or Twitch's image host. The players are embedded the way YouTube and Twitch document, loaded at once and not playing, so each shows its own picture and play button: no picture is looked up or built from the link, and only documented embed options are used. YouTube's is its privacy-enhanced `youtube-nocookie.com`, since it is loaded before the viewer chooses to play.
- With tiles a zoom scales the loaded tiles through Leaflet's own `_moveStart`, `_move` and `_moveEnd`, like its touch pinch does, and only loads tiles once it rests. Telling Leaflet the zoom changed on every frame instead drops the tiles and flashes the background. The zoom is left where the streamer or viewer put it, between whole levels too, since snapping back felt wrong.
- The map wraps around east and west, and only its latitude is locked. Leaflet repeats the tiles but draws a pin in one copy of the world, so `PlaceMap` moves every pin to the copy nearest the middle of the map as it moves, which is enough since the map never shows more than one world's width. Its centre is therefore any number of worlds away: a longitude that goes to Leaflet is moved to that copy first, and one that leaves the map, a picked spot, a moved pin or the view, is wrapped to -180 to 180. A view across the date line has its `west` greater than its `east`.
- The map has no double click or double tap zoom, with Leaflet's own off too: a click on the map deselects the place or puts a pin down at once, and telling a double from a single click means making every click wait.
- Leaflet is only loaded by the map pages, the dashboard's Travels section and the overview's map, which is why they are lazy. The overview only loads its map once the travels card is near the screen, so a viewer who came to tip does not reach the tile servers. That map is `embedded`, since the overview has to keep scrolling, shows no picture over a pin, and a pin opens the place on the streamer's map.
- The shared map at `/travels/` never loads every place: it asks the backend for clustered tiles of what is on screen, a level above the map's zoom, when the map comes to rest, and keeps them for the visit. It only shows new pins once every tile in view has answered, so the pins do not blink while zooming.
- Neither map page follows changes: both load once and a reload shows what is new. Only the dashboard's Travels section listens for them.
- The shared map and a streamer's map are one page (`pages/Travels.tsx`), mounted by both `travels/index.html` and `404.html` and switched in place with `history.pushState`, so the map, its view and the loaded tiles stay when a viewer goes between them. A place's address differs: `#<page id>/<place id>` on the shared map and `#<place id>` on a streamer's.
- `/travels/embed/` is only the shared map, made to be shown in a frame on the Moblin website's home page, which has its address, so it must not be moved. A page around a frame has to keep scrolling, so `PlaceMap`'s `embedded` only zooms on a wheel with Ctrl or Cmd held, which is also what a trackpad pinch sends, and does not drag with a finger, leaving one finger to the page and two to the map. A pin opens the place on the shared map in a new tab instead of in the frame. It shows a place's picture and its streamer's avatar over a hovered pin like the shared map, so a visitor of the website reaches hosts streamers linked and Twitch's or Kick's image host, only on a hover, which the website's privacy page has to say.
- An opened place is its own scrolling pane over the list (`MapSplit`'s `over`), and the list stays mounted under it, so going back finds it where it was left. Restoring a saved scroll position on a new list would land wrong, since the grid's tiles only get their heights after they mount.
- The tag filter is `?tag=` on both maps, kept when a viewer goes between them, repeated for each picked tag. A place has to have all of them, and at most 5 are picked, like the backend counts. A streamer's map filters the places it already has, and the shared map asks for the tiles again with the tag. Its tags to pick from are those of the tiles in view, not of the exact view. The tag search finds the tags beyond the 20 shown: a streamer's map searches the tags it has, and the shared map asks the backend while typing, for every streamer's tags wherever the map is, so a tag found there may have no place in view.
- The shared map's search field also finds streamers, asked for with the tags while typing: those with a place whose account name, display name or login starts with the text. Picking one goes to their map in place like Show only does, with the page id the search answered, so the address is not looked up again.
- A page deployed before its backend gets places and tiles without `tags`, which `data/places.ts` reads as none.
- Places with the exact same coordinates are all shown, their pins tilted apart around the point. A pin only takes clicks on its shape, not its whole box, since the boxes of such pins lie on top of each other. The shared map still shows them as a group until its last zoom level, where the backend stops grouping.
- A click on a group zooms until its places come apart: the map fits the group's box, which puts them in different cells, and goes to the last zoom level when the box is too small for that, since only there are places at the same spot sent as pins. A page deployed before its backend gets groups without the box and zooms two levels.
- `PlaceMap` creates the map in `onSettled`, where Solid forbids creating memos, and the compiler makes one for a ternary in a JSX prop. So it only reads its props in its effect's compute, never in `onSettled`.

## Monitor

- `components/Tiles.tsx` and mobtop's `layout.rs` share one format. `sizes` are exact fractions of the split, and the gaps are each pane's padding with the dividers lying over the boundaries, so splitting or removing a pane never moves its neighbours.
- A leaf keeps its `device` when another panel is picked, so picking a device panel again shows the same device.
- Device panels share one event stream per device through the reference counted `useDeviceFeed` and `usePreviewFeed`. A feed is kept 3 s after its last user goes, so switching a panel or page does not send Moblin `stopStatus` and `startStatus` again.
- `sanitize` checks the saved layout and falls back to the default one.
- A maximized pane only hides the others, so nothing in them reloads.
- On a small screen the tiled layout is `sticky top-0` over a `50dvh` spacer, so a swipe on a pane scrolls the page, which is what a phone browser collapses its bars on. One bar's height of scroll room, as `h-lvh` gives, is not enough for Safari in landscape.
- iPhone Safari only has the Fullscreen API for videos, so `fullscreenOffered` hides full screen where it does nothing. Only leave the mode on `fullscreenchange` when the mode entered it, so a video going full screen in a pane does not end it.

## Admin

- Problems only sums the failure reasons that are our, PayPal's, Stripe's or Moblin's fault. Viewer mistakes and offline streamers are never counted as problems.
- A new failure reason needs an entry in `failures` and `reasonLabels` in `Admin.tsx`.
