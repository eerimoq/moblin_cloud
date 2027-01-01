# Frontend

## Commands

- Build: `npm run build` (runs `tsc --noEmit` first, so type errors fail the build).
- One test file: `npx vitest run src/data/sceneResolver.test.ts`.

Tests are Vitest in Node, `src/**/*.test.ts`, for the pure code in `src/data/` and the scene editor and stream settings stores, which run against a fake `request`. `vitest.config.ts` resolves Solid's browser build, since its server build writes at once and its `flush` does nothing, so a test calls `flush()` before reading what it just wrote, like the app has to wait for it. It is apart from `vite.config.ts` so the Solid plugin's jsdom is not needed, and `src/testSetup.ts` stubs what `i18n.ts` and `links.ts` touch, so `t()` answers English. The scene editor's tests are Moblin's `SceneEditorGeometrySuite` and `SceneResolverSuite` ported case by case.

## Pages

- Multi-page, no router. Adding a page takes three things: the HTML file, its `src/*.tsx` entry and the `rollupOptions.input` line in `vite.config.ts`. The HTML also needs `<script src="/config.js"></script>` before its module.
- Sub pages live in a directory so GitHub Pages serves clean URLs like `/account/`.
- `og:image` is `%SITE_URL%logos/og-image.png`, since X shows no image with a relative address. `vite.config.ts` makes `%SITE_URL%` from `public/CNAME`, like the base, and the Docker image puts its `FRONTEND_URL` there when it starts, so a copy shows its own.
- `404.html` is what GitHub Pages serves for unknown paths, so it renders the addresses with a variable part: `/twitch/<login>`, `/kick/<login>`, their `/travels`, `/<account name>` with its `/tip` and `/travels`, `/dashboard/<platform>/<login>`, `/device/<page id>/<device id>` and `/monitor/<page id>`. The dev server has the same rewrite in `vite.config.ts`.
- An account name is one path segment at the root, so any unknown one of 3 to 25 letters, digits and underscores is rendered as a streamer's overview, which says so when no account has that name. A new top-level page or directory under `public/` therefore needs its name in the backend's `RESERVED_HANDLES` before it is deployed, or an account could already have it.
- `/<account name>` is the streamer's overview (`pages/Streamer.tsx`), with the tip page under `/tip`. `/twitch/<login>` and `/kick/<login>` stay the tip page itself, since those are the links streamers have already shared. `GET /pages/addresses` hands the Moblin website the overview's address. Every account has a name, so every link to a streamer's pages is under it (`namedPaths`).
- The viewer pages name the streamer with `shownStreamer`, which is the profile's `name` with the avatar of the address' platform. Without one, on an address of no platform or a channel without an avatar, it is the profile's `avatar`, the first of the account's Twitch, Kick and Google identities that has one.
- The overview loads once and does not follow changes, like the map pages, and only shows what the public routes already answer.
- The dashboard is at `/`. `dashboard/index.html` stays for the backend's sign in, PayPal and Stripe redirects and old links. An assisted streamer's dashboard stays under `/dashboard/<platform>/<login>`, since `/<platform>/<login>` is their tip page.
- Dashboard, Monitor, Admin, Account, Connect and the devices are one page (`SignedIn` in `pages/Dashboard.tsx`) switched in place with `history.pushState`. Sentinels like `monitorPage` and `adminPage` are values no `streamerId` can be.
- The Account page starts a link with the challenge of a verifier it keeps in `sessionStorage`, and only posts a link token together with that verifier, never one from the address. So a `#link=` address someone else made and sent is never linked to the account signed in on this browser, which would let them sign in to it.
- The backend sends a sign in back to the dashboard with only the session after the `#`, so the sign in buttons keep the section the address named in `sessionStorage` and it is put back when the session arrives. The Moblin website's Add me button links to `/#travels`, which this is for. A sign in that ends in another tab loses the section and shows the first one.
- `/ai/` explains the AI apps to anyone, signed in or not. Its name is shorter than an account name may be, so it is not in `RESERVED_HANDLES`. The prompts it and the dashboard suggest (`data/aiApps.ts`) only ask for what the MCP server's tools do, with the permission each needs, so a changed tool or permission needs them checked.
- `/connect/` is where an AI app sends the streamer to be allowed. The request is in the `#`, and is kept in `sessionStorage` over a sign in, since the backend always sends that back to the dashboard, which then returns to it. It shows no request inside a frame, or another site could trick the streamer into clicking Allow. It is apart from the dashboard's Connect section, which is about Moblin.

## Rules

- Keep the options in `config.js` aligned across the config type, `runtime-config.sh`, `vite.config.ts`, Compose, `.env.example` and the deployment docs. `public/config.js` only sets `backendUrl`, and the Deploy frontend workflow only that and the map tiles from the repository's variables, so every other option has to be optional and an empty one has to mean unset. `runtime-config.sh` does not escape them. Everything in it is public, so never put credentials there.
- Landing-page selection and instance naming are presentation only. Do not let them change provider availability, authorization or device protocols. Keep the original page as the default.

- The base path is dynamic: `/` when `public/CNAME` exists and `/moblin_cloud/` otherwise. Anything referencing a file under `public/` must go through `asset()` in `src/asset.ts`; never hardcode a leading slash in a src attribute.
- Content lives in `src/data/`, not in components: URLs in `links.ts`, effects, Moblin's settings and the remote control types in their own files.
- Backend access goes through `data/backend.ts`. The backend is configured at deploy time, not build time: `backendUrl` in `public/config.js`, which the Deploy frontend workflow overwrites in `dist/` since GitHub Pages can't proxy `/api`. The Docker image replaces the whole file with `runtime-config.sh` when it starts, so a change to `public/config.js` does not reach a copy.
- Server-sent events are read with `subscribe` in `src/sse.ts`, with `fetch` and the bearer session. Change streams only name what changed (`subscribeChanges`) and refetch through the normal GET routes, also when the stream reopens, since events may have been missed while it was closed.
- Theming is Tailwind v4 `@theme` tokens in `src/index.css`. The colors, fonts and shapes are the same as in the website's repository, `moblin_website`. Fredoka, `font-brand`, is only for the Moblin Cloud wordmark; everything else is Nunito Sans, except titles in a font the streamer picked, `font-title`. Dark is the default; light overrides the same names. Use the tokens, not raw colors. The `--color-phone-*` and `--color-cushion-*` tokens are the same in both themes, and the `--color-chart-*` ones are validated for both.
- Never focus an input field on its own (`autofocus`, `focus()` on render), also where Moblin does: only the streamer or viewer tapping it focuses it. The phone replica (`MoblinScreen`) is the exception and focuses its quick buttons filter like Moblin. `Modal`'s dialog has `autofocus` itself, since `showModal()` otherwise focuses its first field.
- Prefer disabling a button that can't be used right now to hiding it, so the buttons around it don't move.
- Enter in a field of a form that saves or sends several fields only leaves the field (`leaveOnEnter` on the form), since on a phone it is how the keyboard is closed. A form of one field and its button, like a search, still acts on Enter.
- `Modal` renders its dialog in `document.body` with a `Portal`, since Safari on iOS does not scroll a dialog opened from inside another dialog's scrolling area, like the place dialog's Add link dialog. The page does not scroll while a dialog is open (`html:has(dialog:modal)` in `index.css`), since a dialog too short to scroll otherwise scrolls the page behind it, and Safari on iOS resizes its address bar as it does.
- `Platform` is a channel, Twitch or Kick, and `SignInPlatform` also has Google, which is only a way to sign in. An account can have no channel at all, and is then shown by its name with its Google photo. Google's branding rules decide its button: the colored G on white with "Sign in with Google", or the G alone, so it never takes another text.
- Icons are inline stroke SVGs in `components/Icon.tsx` keyed by `IconName`; platform logos on a colored disc are `BrandIcon`.
- Sign in platforms and payment providers come from `GET /config` (`signInPlatforms` and `paymentProviders` in `data/account.ts`). Sign in offers none until it answers, so an unconfigured one never flashes, and all when it fails. An assistant's `settings` say neither provider is configured, so texts use `paymentProviders`. The admin page goes by its stats' `integrations`.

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

### What a browser reaches

- The travels maps are OpenFreeMap's vector tiles in its `liberty` style, drawn by MapLibre under Leaflet, which draws the rest and takes the gestures. `mapTilesUrl` names raster tiles instead, which Leaflet draws. Without WebGL 2 the tiles are OpenStreetMap's raster ones. Nothing of the map is bundled, so without those servers there is no map.
- The spot previews and the privacy regions' maps are always raster tiles, OpenStreetMap's unless `mapTilesUrl` is set, since a page can have many and browsers limit how many WebGL contexts it has.
- OpenMapTiles and OpenStreetMap must be credited on a vector map, which their licenses require.
- Besides the tiles, a viewer's browser only reaches the hosts the streamer linked, when a place is opened: YouTube's and Twitch's players, Kick's player for a live stream on Kick, Kick's clip host for the thumbnails of linked Kick clips and the hosts of linked images. The exceptions are a map's list of places, which loads each place's picture as it scrolls into view, and a hovered pin, which loads its place's picture and its streamer's avatar from Twitch's, Kick's or Google's image host. On the shared map those are places of every streamer in view, so a viewer reaches hosts any streamer linked.
- The players are embedded the way YouTube and Twitch document, loaded at once and not playing, so each shows its own picture and play button: no picture is looked up or built from a link, and only documented embed options are used. YouTube's is `youtube-nocookie.com`, since it is loaded before the viewer chooses to play. Kick documents no clip player, so a linked Kick clip is the `thumbnail` the backend looked up, as a link to the clip, and the plain link without one.
- A place's picture is its own link to an image, never a linked image or a video's. The place editor suggests thumbnails of linked YouTube videos and Twitch clips for it, so a viewer then reaches their image hosts.
- Never load a sharing service's own button or script: the share menu's services are plain links to their share pages, so a viewer only reaches one by picking it.
- The dashboard's place search asks OpenStreetMap's Nominatim from the streamer's browser, never a viewer's. Its usage policy forbids searching while typing and more than a request a second, so it only searches when the form is sent and never while a search is running, and the results credit OpenStreetMap. A new place's country tag takes at most one reverse lookup a second.
- The country outlines are bundled for the same reason, since a viewer's browser must not ask Nominatim or Overpass: `public/countries/<code>.json`, written by `just country-outlines` from Natural Earth's ISO edition, except Serbia and Kosovo, which are OpenStreetMap's, so an outline is what Nominatim gave the places the country tag for. They are left out of oxfmt (`.prettierignore`), since formatted they are a third bigger.
- Leaflet is only loaded by the map pages, the dashboard's Travels section, the overview's map and the location settings' privacy regions, which is why they are lazy. The overview only loads its map once the travels card is near the screen, so a viewer who came to tip does not reach the tile servers. `PlaceEditor` is lazy too, so a viewer never loads it.

### Places

- The dashboard reads the places from the signed in list, the only one with the private ones and each place's `public`. Every other page reads the public list, so a streamer's own travels page shows them what viewers see.
- A map page's Edit only edits a place that exists, since a new place asks Nominatim, which only the dashboard does. What the page shows stays the public list, asked for again after each change.
- A country is a tag: the English name of the country code (`countryTag`), never Nominatim's own name, so it is the same in every language and matches across streamers. The place editor's Countries field only takes a country and its Tags field refuses one, so a country is always stored as the tag the maps count, and the 10 tags include them. A counted tag a browser's `Intl` does not know as a country is left out.
- A link is in a spot by the spot's position in the place's `spots`, so removing a spot goes through `withoutSpot` and reordering through `movedSpot`. A spot's pin id starts with `spot:`, which no place's id does. A link to a spot goes wrong when the streamer reorders them.
- The place editor's maps are only mounted once their dialogs are open, since Leaflet can't fit a map that has no size yet. Its search is a form of its own and forms can't be nested, so it sits outside the editor's form, and the footer's buttons name that form with `form`.
- A KML or KMZ file is read in the streamer's browser (`data/kml.ts`, with its own XML and zip readers, since the tests run in Node without `DOMParser`), so the backend never parses a file. An export writes every field again under `moblin_*` names in `ExtendedData`, which the importer prefers, so an exported file imports unchanged. Imported places get no country tag, since Nominatim allows a request a second.
- A place with a date after today is planned, which nothing is stored for. A place has no time zone, so today is the day in the earliest one, UTC+14: a place is visited up to a day early, but never planned once its day has started where it is. Planned is not the days from tomorrow on, since those also have a place of several days that has started. `inDays` and the backend's tiles have to agree on which places some days have, and `soonestFirst` on their order.
- `currentPlaces` picks the place that keeps its pin while a streamer's other places are dots, and follows the backend's `CURRENT` (`backend/src/places.rs`), so the pin is where the streams and clips go.
- The frontend only has to work with the latest backend, so it takes what that backend always sends as given: no fallback for a missing field or route. A backend change the frontend needs is therefore deployed before the frontend.

### The map

- `PlaceMap` creates the map in `onSettled`, where Solid forbids creating memos, and the compiler makes one for a ternary in a JSX prop. So it only reads its props in its effect's compute, never in `onSettled`.
- What a page puts on top of a map, like `MapToggles`, goes in `PlaceMap` as its children, never beside it: the map listens on the box around itself and its children, so they activate an embedded map and zoom with the wheel, while anything beside the map counts as pressing elsewhere. The timeline is beside it for that reason, since the map zooms on a wheel over its children.
- An `embedded` map leaves one finger and the plain wheel to the page, which has to keep scrolling, until it is clicked or pinched. In a frame nothing tells it a tap landed on the page around it, so it hands the finger back 5 seconds after the last touch.
- A zoom scales the loaded tiles through Leaflet's own `_moveStart`, `_move` and `_moveEnd`, like its touch pinch does, and only loads tiles once it rests. Telling Leaflet the zoom changed on every frame instead drops the raster tiles and flashes the background. The zoom is left between whole levels, since snapping back felt wrong.
- `vectorLayer.ts` has MapLibre draw at once when Leaflet moves. MapLibre's own next frame is one frame late, so the pins would slide over the map. It replaces the binding's own events, which stop following from `zoomstart` to `zoomend`: a pan that interrupts the glide after a pinch leaves out the `zoomend`, so the map slid away from the pins and jumped back. It is only imported when a vector map is drawn, so a copy with raster tiles never loads MapLibre.
- MapLibre only draws the three worlds on each side of the middle one, and the Leaflet binding turns off its wrapping, so `vectorLayer.ts` wraps the centre itself, or the map runs out after a few times around.
- The map wraps around east and west. Leaflet draws a pin in one copy of the world, so `PlaceMap` moves every pin to the copy nearest the middle of the map. Its centre is therefore any number of worlds away: a longitude that goes to Leaflet is moved to that copy first, and one that leaves the map is wrapped to -180 to 180. A view across the date line has its `west` greater than its `east`.
- There is no double click or double tap zoom, with Leaflet's own off too, since telling a double from a single click means making every click wait.
- A pin's z-index comes from its latitude at zoom 10 (`steadyMarker`), not from Leaflet's rounded pixel position, which it recomputes on every zoom frame, so overlapping pins flickered. `zIndexOffset` is scaled above that range.
- A pin with an avatar is hidden until the avatar is decoded, for at most 300 ms, since Safari draws a loaded `img` some frames after it is in the page and the pin was white until then, also with `decoding="sync"`. Only the first pin with an avatar waits, or a rebuilt pin would blink. This is the one use of `decode()`, which is fine for a picture as small as an avatar.
- A pin only takes clicks on its shape, not its whole box, since places with the exact same coordinates are tilted apart around the point and their boxes lie on top of each other.
- A map of picked streamers can have thousands of places, and Leaflet moves every marker on every zoom frame, so `PlaceMap` only has markers in and near the view and `placeDots.ts` draws every dot on one canvas. The canvas is redrawn when the map moves, which a CSS animation does not tell, so `smoothZoom` replaces Leaflet's animated zoom with a flight. Places become dots above 400 in view and pins again at 300, so they do not switch back and forth while panning.
- `placeDots.ts` reads each accent's color once from the page's CSS, so a pin that can be a dot always says its accent, `blue` for the default: without one it takes the color of the streamer's page the map was first on.
- The fog is one path, the world with every visited country's rings as holes. Neighbours are simplified separately, so `just country-outlines` splits every ring where its neighbours change and simplifies each border once, with the finer of the two tolerances, or the fog shows a thin line along the border of two visited countries. For the same reason the fog and the outlines have Leaflet's own simplification off (`smoothFactor: 0`). Below zoom 5 the fog uses `public/countries/coarse/`, since the detailed outline of a country like Canada is hundreds of kilobytes.
- Leaflet only draws vectors around the view and scales them until a zoom rests, so the outlines have their own renderer, redrawn during a zoom out, with their stroke divided by that scale.
- `PlaceList` only builds the tiles near the screen when a list is longer than 60 places and pads for the rest from the height of the rows it has, so every tile in a list has to be the same height.
- The buttons on and below the map act on `touchend` (`tapButtons`), since a phone often makes no click of a tap while the timeline plays and the page changes on every frame. So a control there must be a button, never a native `<select>`, whose options a phone then does not open.
- An opened place shows at once what the list or its pin knows, and the rest when the streamer's places are loaded. So what loads late only goes below what is already shown: a place's text is below its picture, and the shared map does not use the streamer's title font.
- A pin is rebuilt when any of its fields change, so a loaded place must not give a tile's pin a field the tile leaves out, like the date.
- An opened place is its own scrolling pane over the list (`MapSplit`'s `over`), and the list stays mounted under it, so going back finds it where it was left. Below `lg` the document scrolls instead, since Safari on iPhone only minimizes its address bar then, and the map's height is in `svh` so it does not change with the address bar.

### The shared map

- The shared map at `/travels/` never loads every place: it asks for clustered tiles of what is on screen, a level above the map's zoom, when the map comes to rest, and keeps them for the visit.
- Its list, streamers and countries are asked for with the exact view (`/places/latest`), never built from the tiles: a tile is a 512 pixel square, so the newest places of the tiles around a small map can all be off screen. The view is not rounded, since the 50 newest of a wider area filtered to the view are fewer than 50.
- New pins and the view's list are shown together, once every tile in view and the list have answered, so the pins do not blink while zooming and the list never shows another view than the pins.
- Neither map page follows changes, and the tiles are kept for 10 minutes by the browser and a minute by the backend, so they can disagree with a streamer's loaded places. The loaded places win: the page never shows a place of that streamer it can't open.
- Picked streamers are `?streamer=<page id>`, up to 10: page ids, since a rename would break a shared link. Their places are loaded whole and filtered on the page, because the tiles and the view's list can't be filtered by streamer. Only they and a streamer's map have every place, so only they have the timeline.
- At most 5 tags are picked, like the backend counts.
- A group shows its streamer's avatar only when all of it is one streamer's. A group of 100+ is always a circle, since the backend looks at no more than 100 places of a cell, so its count, average, recent dot and `pages` are of those only.
- A live place drawn as its own pin over the groups is taken out of its cell's group (`withoutApart`). The opened place is not, so opening one changes no group: its group still counts it. That holds only while the backend groups by the cells 3 levels below the tile (`level`), so changing that grouping needs it changed too. Groups closer than half a cell are joined (`withNearGroups`), measured in cells and not pixels, so the pins do not change while zooming.
- The live places (`GET /places/live`) are asked for again every 5 minutes while the tab is visible, the one thing the map pages ask for again. A live place is drawn whatever the tags and days, so a stream is never hidden in a group or by a filter.
- `/travels/embed/` is framed by the Moblin website's home page, which has its address, so it must not be moved. A pin opens the place in a new tab instead of in the frame. A hovered pin there reaches hosts streamers linked, which the website's privacy page has to say.

### Addresses

- The shared map and a streamer's map are one page (`pages/Travels.tsx`), mounted by both `travels/index.html` and `404.html` and switched in place, so the map, its view and the loaded tiles stay. A place is `#<page id>/<place id>` on the shared map and `#<place id>` on a streamer's.
- Opening, changing and closing a place push a history entry, so going back closes it, while a shown spot, the filters and the view only replace the address.
- The address follows the map (`?map=<zoom>/<latitude>/<longitude>`), so it is always what is on screen and what a viewer shares, and a page opened with it shows exactly that view. Safari refuses `replaceState` when it is called too often, so that rewrite is allowed to fail. Going back or forward moves the map to that entry's view, since `follow` would otherwise write the current view over it.
- The filters are in the address and kept between the two maps, but never a day for visited and planned, so a link shared today is still right tomorrow. The timeline and the sidebar's switch are not in it.
- The map pages keep the live places layer in the address, while the overview, the Twitch panel and the embedded map keep it for the visit only, since their addresses are the streamer's or the website's.
- A shared link is the backend's `/share` page (`sharedLink`) with the place in `?place=`: GitHub Pages serves the same tags to every address, never sends a crawler what is after the `#` and answers a streamer's map with a 404. So the maps must never take a `place` parameter of their own.

### Timeline

- A click or tap never moves it, which is on purpose, and it never moves the map. A drag goes the way it started, sideways or up and down, so a slanted drag in time does not zoom.
- The shared map's year and month bar (`PeriodBar`) is not this timeline: a tap or drag there does pick, since it sets the Dates filter. A drag only sets it when let go, or every month passed would ask for new tiles. Its bars are empty with a backend from before `/places/months`, and everything else in it still works. Hiding it keeps the filter, which the sidebar's Dates still show.
- A hidden timeline never filters: hiding it moves it to its end.
- While it is dragged, the sidebar (`rested`) only follows every 200 ms: building tiles and pictures and changing the page's height at every place made a drag on a phone stop.
- The list keeps its places until the first pictures of the next ones are loaded (`readyPictures`), and a tile keeps its element and its old picture under the new one (`layers`), since a loaded picture is still drawn some frames after its `img` is in the page. A layer covers the whole tile without being see-through, or the old picture shows beside a narrower one.
- Pictures, unlike a pin's avatar, are never decoded with `decode()` nor `createImageBitmap`, which stop the page in Safari for up to 350 ms. A backdrop is blurred at a tenth of its size and stretched, since blurring at full size for every new tile stopped the page too.
- Below `lg` the pictures are in a row between the map and the timeline (`PlaceStrip`), since the hand dragging the timeline covers the list. The row keeps its height whatever it shows, so the timeline does not move under the finger, and slides in with nested `sticky` only, since taking it out of the page would make what is below it jump. The page is therefore always at least the row taller than the screen.
- Pins only glide when the day (`day`) changed, since the last started places also change with the view, and not with reduced motion. A frame moves a glide, and play, by at most 50 ms, since a phone stops for longer than a whole glide while it shows a large picture.
- The timeline cancels `touchstart` and `selectstart`, since Safari selects the page's text from a drag on it. It does not cancel `mousedown`, since a click then shows the keyboard's focus.

## Monitor

- In `components/Tiles.tsx`, `sizes` are exact fractions of the split, and the gaps are each pane's padding with the dividers lying over the boundaries, so splitting or removing a pane never moves its neighbours.
- A leaf keeps its `device` when another panel is picked, so picking a device panel again shows the same device.
- Device panels share one event stream per device through the reference counted `useDeviceFeed` and `usePreviewFeed`. A feed is kept 3 s after its last user goes, so switching a panel or page does not send Moblin `stopStatus` and `startStatus` again.
- `sanitize` checks the saved layout and falls back to the default one.
- A maximized pane only hides the others, so nothing in them reloads.
- On a small screen the tiled layout is `sticky top-0` over a `50dvh` spacer, so a swipe on a pane scrolls the page, which is what a phone browser collapses its bars on. One bar's height of scroll room, as `h-lvh` gives, is not enough for Safari in landscape.
- iPhone Safari only has the Fullscreen API for videos, so `fullscreenOffered` hides full screen where it does nothing. Only leave the mode on `fullscreenchange` when the mode entered it, so a video going full screen in a pane does not end it.

## Admin

- Problems only sums the failure reasons that are our, PayPal's, Stripe's or Moblin's fault. Viewer mistakes and offline streamers are never counted as problems.
- A new failure reason needs an entry in `failures` and `reasonLabels` in `Admin.tsx`.
