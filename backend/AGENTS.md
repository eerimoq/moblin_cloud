# Backend

One binary, `src/main.rs`. The routes and who may call them are in `src/api/AGENTS.md`.

Run a single test: `cargo test payments::tests::orders_survive_restarts`. The API's share `start_api_with`, the socket helpers and the fake PayPal, Stripe, Twitch, Kick and Google servers in `src/api/tests/test_utils.rs` and the `fake_*.rs` beside it.

## General

- It stops on SIGTERM or Ctrl-C by finishing the requests in flight first, so a deploy never cuts a payment capture off between taking the money and saving the delivery. Streams that never finish by themselves end when the shutdown starts (`Api::stopping`).
- It raises its open files limit to the hard limit at start (`limits.rs`), since every event stream, Moblin socket and outgoing request is a file and the usual 1024 runs out with about a thousand connections, failing payment captures too. A failure to raise it only warns.
- It does not start without `--backend-url` and `--frontend-url`, which have no defaults so a copy never points at cloud.moblin.app by mistake.
- Everything optional degrades rather than fails: without a platform's credentials its sign in answers 503.
- `--twitch-sign-in-url`, `--kick-sign-in-url`, `--google-sign-in-url`, `--paypal-url` and `--stripe-url` are for local development and the system tests only.
- SQLite in `database.rs` is shared by `Accounts`, `Pages`, `Orders`, `Deliveries` and `Counters`. Writes, and the reads a write in the same lock depends on, go through `Database::lock`. `counters::bump` takes a connection, for callers already holding the lock.
- Everything that only reads goes through `Database::read`, one of a pool of read-only connections, one per core, so a read never waits for a write or holds one up, and reads run side by side. A statement that writes fails on it, also a `DELETE` or `UPDATE` with `RETURNING`. Never take it while holding `Database::lock`: with every read connection taken by callers waiting for the lock, the two wait for each other.
- It does not start without `--database` either, since the read connections need a file. The unit tests' `Database::temporary` files are in `moblin-cloud-tests` in the temporary folder, which the first one of a run empties.
- `CREATE TABLE IF NOT EXISTS` never adds a column to an existing table, so a new column is also added by `migrate` in `database.rs`, checked with `pragma_table_info` and given a default. The `DROP INDEX IF EXISTS accounts_page_id` is there because databases from before November 2026 have that non-unique index, and `CREATE INDEX IF NOT EXISTS` only checks the name, which is why the unique one is `accounts_page_id_unique`.
- Requests, the remote control traffic and the AI apps' tool calls are counted in memory only, so a restart starts over.

## Counters

- Measurement points come in pairs: `<name>` for successes and `<name>Failed:<reason>` for failures, where the reason is the `reason` slug every `Failure` carries (`counted` does the bumping). A new reason needs adding to the admin page; see `frontend/AGENTS.md`.
- Per provider counters count from the moment the provider is asked, so the page's own refusals only count under the kind.
- A captured payment is counted for its kind and provider in the same transaction as its delivery, so it is counted once however it was found.

## Payments

Order stages only move forward: `created`, `capturing`, `captured`.

- `capturing` means the provider has been asked at least once, so the money may have been taken and only the provider can tell. An order the provider refused or the viewer had not approved stays `capturing`, like one the provider reviews.
- The stage moves to `capturing` before the provider is asked, so a database that cannot be written refuses the capture before any money moves.
- `captured` is saved together with its delivery in one transaction (`record_capture`). Two captures at once are harmless: the provider answers the second one already captured and a capture is saved once.
- A lost provider answer (a transport error, a 5xx or an unreadable body, `CaptureError::Unknown`) is looked up at the provider at once. The page retries network errors and 5xx answers, so a payment that went through never shows an error. A second capture can't take the money twice.
- A capturing order the provider has not captured stays capturing, since a lost capture may still complete after the lookup, until `settle_orders` removes it 30 minutes after creation. A pending review that completes days later still delivers.
- An order has 30 minutes to be paid, since a tip that late is no use on stream. That deadline, the settle, delivery retry and stream recheck intervals and the wait for Moblin to answer a control have hidden options (`--payment-deadline` in seconds, `--settle-interval`, `--delivery-retry-interval`, `--access-recheck-interval` and `--moblin-answer-timeout` in milliseconds, like `--live-interval` and `--clips-interval`) only for the system tests to shorten, so production never sets them. The deadline stays in seconds since an order's age is counted in whole seconds. Money a lookup finds taken past that is refunded instead of delivered (`refund_late`). A refund the provider refuses, from a streamer who connected PayPal before the `REFUND` feature was asked for, delivers late instead, and one whose answer was lost is retried every minute.
- Stripe payments the backend gives up on are cancelled, so the hold on the viewer's card is released.
- Spins need Moblin's wheel both to create an order and to capture it, and videos a Moblin that takes them. Tips need no connected streamer.
- Tip and spin orders share `capture_order`, which refuses an order of another kind.

PayPal:

- The merchant ID only ever comes from PayPal's seller onboarding; the return URL's parameters are never trusted.
- Orders name the merchant ID as payee, never the email: PayPal no longer accepts emails as the SDK's `merchant-id`, and it would be public.
- Orders ask for `IMMEDIATE_PAYMENT_REQUIRED`, so funding that settles later is not offered and fewer captures end pending.

Stripe:

- Direct charges on the connected account (`Stripe-Account` header) with `capture_method=manual`, captured by the backend like a PayPal order.
- The country is picked by the streamer, since Stripe can't change it later.
- There are no Stripe webhooks; a revoked account only fails new payments until the streamer checks again.

## Deliveries

- At least once delivery to Moblin, retried until Moblin answers `ok`; Moblin's dedup on `requestId` makes the retries safe. A resend needs a new `requestId` (`<order id>-<resends>`) or the dedup swallows it.
- Spins go to the wheel device and tips and effects to every device the page knows, so one briefly disconnected still gets it when it comes back.
- Videos only go to the device that says it takes them (the `mediaShare` event), like spins to the wheel device, and one at a time; see Videos.
- A delivery is only given up after 7 days, the one way a paid request is allowed to fail.

## Videos

- The backend never passes a viewer's link on: it parses the YouTube video id or the Twitch clip slug out of it (`youtube.rs`, `clips.rs`) and Moblin builds the address to load from that, so Moblin only ever loads YouTube and Twitch.
- Clips play whole, so their length comes from the lookup and one longer than the page's longest video is refused. They are looked up with the Twitch sign in's app, so without it they are refused, and in local development a clip is whatever the fake Twitch makes up for a real slug.
- The Twitch and Kick app tokens are kept for nine tenths of their lifetime, whatever it is, and dropped when a request with one is answered 401, since either can revoke them. So every request with an app token passes its error through `Auth::refused`, or a revoked token is used until it expires.
- Every YouTube video is looked up at YouTube's oEmbed before an order or a subscriber's request is taken, which refuses videos that can't be embedded before any money moves and gives the title the moderators see. `--youtube-url` points it at the fake YouTube and is for the system tests only: local development looks up the real YouTube.
- A moderated video is a delivery with `held` set, saved in the same transaction as its capture, and the delivery loop skips held ones. Approving clears the flag. Rejecting refunds a paid one before removing it, and while the provider refuses or loses the refund it stays held, so a video is never dropped with the money kept. A rejected subscriber's video is not given back.
- A held delivery is given up after 7 days like any other.
- `media.seconds` and `media.moderated` also hold for subscribers' videos while paid videos are off, as the feature's `enabled` is only about paying.
- The backend owns the queue: the videos that wait are the unfinished deliveries, oldest `requested_at` first, so they survive a restart of the backend or of Moblin. Moblin only ever has the one it plays.
- The next video is sent when the device's last `mediaShare` event says it plays nothing, and the queue is not paused. Moblin sends that event before it answers the tip, so a video Moblin took but does not play (one it already had) leaves it free and the next one follows at once.
- A video is delivered once Moblin answers `ok`, so one cut off by Moblin leaving is not played again. Moblin ends a video that never starts or never ends with its own timers, so the backend has none.
- Pause is kept in memory per page, so a restart resumes the queue. It only stops the next video from being sent. Skip is an ordinary control to the device.
- The `playing` state's `requestId` is Moblin's request id, so a video sent again is `<order id>-<resends>` there.
- How a video ended is the `idle` state's `lastEnded`, saved on its delivery as `outcome` for the recent lists. A video that failed is never sent again by the backend: the next one follows, and sending it again is the streamer's or an assistant's Send again, which clears `outcome`. Moblin repeats `lastEnded` in every `idle` event, so it only counts for the delivery whose Moblin request id it names, and a reason the backend does not know is read as none.

## Moblin sessions

- `remote_control.rs` serde types mirror Swift's synthesized `Codable` (`{"ping":{}}`, optional fields omitted).
- The reactions and filters are not listed in the backend: `triggerReaction`'s `reaction` and `setFilter`'s `filter` are passed on as they come and Moblin answers `unknownRequest` for one it does not have, so a new one in Moblin needs no new backend. The names in the AI apps' tool descriptions and `schemas/macro.json` are only examples.
- Moblin never sends a close frame, as NWWebSocket's `disconnect()` only cancels the connection. So every disconnect of today's Moblin is kept `reconnecting` for a minute: it keeps its place and wheel, gets no requests and counts towards the 5 devices. A close of code 1000 ends the session at once.
- A device is told apart by the `streamerId` of `identify`, Moblin's per install id. One without it and a sixth device of a page are answered `identified` with an `error` result, so Moblin keeps retrying, before the socket is closed.
- Moblin pushes status only while a page is open: the first watcher sends `startStatus` and the last one's guard `stopStatus`. Every event carries `topRight`, and Moblin adds `general` and `topLeft` to the first event and then only to an event where the part changed. It ignores the `filter`, which stays in `startStatus` because an older Moblin can't decode the request without it. An older Moblin only ever sends `topRight`, so `getStatus` is sent when watching starts and by `poll_status` every 5 s, until a status event of the connection carries `general` or `topLeft`.
- A `Monitor` outlives the device's sessions, so watchers keep it when the device reconnects, and a device connecting while watched is sent the requests again (`resume_watching`). The preview works the same way apart from the status monitors.
- Moblin's `identify` carries an `appAttest` the backend ignores: whoever has the Moblin Cloud key may connect, with any client.
- Older Moblins answer empty settings, push nothing and ignore the controls, and their settings have no `moblinCloud`.
- Moblin never reports its tally, so the session keeps the last one shown through the backend for the device list, and a change is an `account` change. Moblin hides it whenever the connection drops, so a device connecting again while its session lingers is sent it again, and it is forgotten with the session.
- A new Store icon in Moblin needs a row in `icons.rs`, or the backend ignores it. The page plays an effect's sound from the frontend's `public/effects/<id>.mp3`, copied from Moblin's `Alerts.bundle`, so a new row in `effects.rs` needs its file there. Moblin only plays the ones in its `allBundledAlertsMediaGallerySounds`, by the name in `effects.rs`.

## Sign in and accounts

- Session, viewer (`viewer:`) and link (`link:`) tokens are signed the same way and none is accepted as another. A session is only accepted while its generation matches the account's `sessions` counter.
- `signed_in` also accepts a session whose account id is a Twitch user id, from before the ids were renamed, so renaming signed nobody out.
- The sign in state must match the `moblin_sign_in_state` cookie, so a callback URL only works in the browser that started it.
- A link's callback touches no account: the Account page posts the token with its session, so a callback link handed to someone else links their own identity to their own account. The link token is no proof of who started the link, so a link is started with a challenge (`link=<challenge>`) and its token only links with the verifier, which only the browser that started it has. Without that, a streamer who opens someone else's `#link=` address links that person's identity to their own account, who then signs in to it. Nothing is ever merged: an identity of another account is refused.
- The code a sign in with `port` and `challenge` sends is traded for the session with the verifier, so neither another program that gets the code nor a website that started the sign in can use it.
- Moblin signs in with `app=moblin` and `challenge` instead, and its code is sent to `moblin-cloud://sign-in`, an address only the sign in sheet Moblin opened gets. `POST /auth/moblin` trades it, with the verifier, for the Moblin Cloud key, never for a session: `/auth/session` refuses Moblin's codes and `/auth/moblin` a program's. The address is a contract with Moblin's `MoblinCloudAuth.swift`. Twitch is asked with `force_verify` then, so it always shows which account signs in and lets the streamer change it, since the sheet shares the browser's Twitch sign in and Moblin's log out can't end it.
- Google is a way to sign in and not a channel (`Platform::is_channel`): it has no address, viewers, assistants or live streams, so code that takes an identity for a channel has to leave it out. It is asked with `select_account`, since many have several Google accounts.
- A Google name is often the streamer's real one, so nothing of a Google identity but its photo is shown to anyone but its owner and the admin page. The photo is the avatar of an account whose channels have none. The email is never asked for, the login is empty so it names no account and finds no page, and `Account::name` is the shown name for an account without a channel. A new account from Google is `streamer` with a number.
- The identities are sorted Twitch, Kick, Google, as the first channel is what `Account::name` goes by and the first avatar what `Account::avatar` does. A page opened by a channel's address shows that channel's avatar instead. That is the only place a channel's avatar is picked: an assistant sees the account's avatar, however they were added.
- A backend from before Google fails to read an account with a Google identity, so going back to one breaks those accounts.
- An account's last identity can't be unlinked, nor one that would leave only unconfigured platforms, since those can't sign in.
- The Moblin Cloud key is only used by Moblin's WebSocket and only leaves the backend in the signed in account and to a Moblin that signed in. The page id is public, unrelated to the key, and stays when the key is replaced.
- Every account has a name (`handle`), which is the address of its overview at `/<name>` with the tip page and travels under it. `/twitch/<login>` and `/kick/<login>` keep working beside it. A new account gets its first login as name, or the closest free one (`free_handle`: other characters become underscores, a number is added when it is taken or reserved), and nothing else ever sets it but the streamer, who can change it but not remove it: a later rename on the platform and a linked second platform change nothing. The column stays nullable since SQLite can't add `NOT NULL` to an existing one, so `migrate` names every account without a name at each start, the exact logins first, Twitch before Kick, so no account loses its own login to another's number. It is set with its own `UPDATE`, never through `change`, whose `INSERT OR REPLACE` would delete the account that has the name instead of failing. A reserved name is answered as taken, so the list of the frontend's paths is not told apart from accounts.
- The streamer's pages call them by the account's display name, or by its name while it has none, never by a Twitch or Kick name, so the pages say the same whichever platform's address they were opened through. Only the streamer sets the display name, and it is not unique. The handle and the display name are saved together, in one request and one transaction, so a refused handle never leaves half of what the streamer saved. The dashboard calls the signed in account and an assisted streamer the same. An assistant stays their Twitch or Kick name in the assistant list, among a device's watchers and on `sendMessage`, since that name is the one the streamer added and a display name is anything its owner types. For the same reason the shared map shows the handle beside a display name. The admin page finds accounts by handle and display name, never by a Twitch or Kick name, and lists them with their display name and their identities, which are the verified part. Test sends and the Stripe account still go by the first identity's name (`Account::name`).
- Starting to connect PayPal needs a session issued in the last 10 minutes.
- Deleting an account never touches PayPal or Stripe accounts.
- Only allowed accounts (`access.rs`) is turned on from the admin page, not by an option, so a self-hosted copy changes it without a restart. While on, an account signs in when any of its identities is allowed. Admins always can, so the admin is never locked out. Premium accounts are not allowed automatically.
- The first time it is turned on, every identity that exists then is allowed, so turning it on cuts no one off. Later times allow no one new, so turning it off and on again doesn't bring back people the admin removed.
- A refused sign in creates no account, only a request the admin page lists. Removing an identity ends its account's sessions through `signed_in`, but the page, its orders and its Moblin keep working, so it never breaks a stream in progress.
- Verified is the account's `verified`, set on the admin page only, and all it does is show visitors a blue check: nothing is allowed or refused by it. It stays when the streamer changes the handle or the display name, which was decided to keep it as simple as premium, so an admin takes it away from an account that misuses it. Like `banned` it has to be in `COLUMNS`, or `change` clears it.
- A verified account's places have `verified` set too, copied when the account is verified and when a place is added, so a tile asked for with `?verified=true` is one range of the partial index `places_verified_cell` and its work does not grow with the places of everyone else. With a tag it is the verified ones among the first 1000 places with the tag, and the latest places in view among the 5000 newest anywhere are filtered after that limit, like the tags. A tile's `tags` are the same with and without it. Verifying forgets the kept tiles, but a browser keeps its own for 10 minutes.
- A ban is the account's `banned`, set on the admin page, and never an admin's, so the admin is never locked out. It is on the account rather than on its identities since a banned owner can't sign in, so can neither delete the account nor unlink an identity to start over with it. An identity that was never linked can still make a new account.
- A banned account is only found by its id (`get`), for the admin page and `signed_in`: every lookup by page, handle, login or Moblin Cloud key leaves it out, so its pages are not found, it takes no orders, its assistants are refused and its Moblin's socket is answered like an unknown key. A new lookup of accounts for anyone but the admin needs `NOT banned` too. The handle stays taken.
- `banned` has to be in `COLUMNS`, or `change`'s `INSERT OR REPLACE` clears it, for example when PayPal's webhook disconnects a banned account.
- Banning and lifting a ban both end the account's sessions, so a session from before the ban never comes back.
- An account's `last_used` is for the admin page only and is written at most once an hour, so a signed in request, a Moblin connecting or an AI app's call usually writes nothing: `used` checks the account the caller already read before it takes the lock. Viewers and webhooks are not a use, and an assistant's request is a use of the assistant's account, not the streamer's. It is 0 for an account not used since it was added, which the admin page leaves out.
- A banned account's places and their tags have `cell` -1, which no tile's range has, so they leave the shared map without the tiles joining the accounts. Not `NULL`, which `migrate` fills in at every start. Lifting the ban sets the cells of the published places again. `tag_counts` only counts the tags with a cell on the map, kept by triggers on `place_tags` that also follow a changed `cell`, so the tag search never suggests a tag that only banned accounts or private places have.
- An order of a banned page that is not yet `capturing` is refused as expired, so no money moves after the ban. One already `capturing` settles as always: money the provider took becomes a delivery, which waits for a Moblin that can't connect and is given up after 7 days, or delivered if the ban is lifted before.

## Subscribers

- Spins without a payment are only those of Twitch and Kick subscribers and the streamer's and assistants' own tests.
- They need a linked identity on a configured platform, whatever the settings say (`linked_tiers`).
- Viewer sign in creates no account. The token lasts 24 hours, since the tier is a snapshot.
- Allowances are keyed by `Viewer::key` so the two platforms' numeric ids never collide, and are counted in one transaction per UTC month.
- Kick's check is an unofficial website API. A failed check grants nothing and tells the viewer, rather than saying they are not subscribed.

## Pages

- The currency only changes while tips, the wheel and effects are all off, so their amounts never silently switch currency.
- Each `Feature` has `enabled` next to its values, so turning one off keeps them. It defaults to true, so settings saved before the flag are on.
- Only premium accounts upload a banner and pick a font or custom color. Premium is a flag on the account set on the admin page, and admins only have it when made premium there too. Taking it away keeps what they have and only stops new choices. They also get `auto_clips` and 2000 places instead of 500, and keep the ones over 500 when it is taken away, with no more added until they are under it.
- `banner` re-encodes every upload, so nothing but pixels is kept.
- A `page_images` row with empty `data` has its bytes in the storage (`--storage`, a directory or an `s3://` bucket), and one with bytes is from a backend without it, which moves them at its next start with one. There is no move back, nor one between a directory and a bucket, since the backend only knows one storage.
- S3 refusing the probe file at start stops the start, since that is a wrong key or bucket, but an outage only warns, so it never takes tips down. S3's requests are signed in their URL, so an error must lose its URL before it is logged, and only the code of S3's answer is, as the rest can repeat the signature.
- A banner's file is saved before its row and removed after it, so a crash leaves a file without a row, never a row without its file. The start removes those, under `banners/` only, so another kind of file needs its own directory and its own cleaning. An empty or wrong database therefore empties `banners/`, and two copies sharing a bucket need different prefixes.
- A request whose client leaves is dropped at its next `await`, but a file change already started goes on, on the blocking thread or in its own task for S3. It therefore takes the storage's lock with it, or a late remove could delete the same file saved again after it.

## Places

- A new place is private, whether saved in the editor or imported, until the streamer publishes it, and `update` never changes that, while Moblin's `create` and `edit` say which it is. An import with `public` true adds its places published. The map has no on and off: it is public once it has a published place, which is what the profile's `map` says.
- A published place needs a date, as the timeline and the live places can't use one without: publishing skips the undated places and answers how many, or refuses when nothing else was published, an import with `public` adds them private, and `update` and Moblin's `create` and `edit` refuse to leave a published place without one. The places published without a date before that stay published, so the maps still have to handle them.
- A private place has `public` 0 and, like a banned account's, `cell` -1 on itself and its tags, so no tile has it. Only the signed in list (`list_json` with `all`) has the private places, with each place's `public`; the public list never has them nor the field. They count towards the 500 or 2000 like the others.
- An import adds every place or none, in one transaction, so a refused import leaves nothing half added. An invalid place is named by its position in the request, since the page shows the error as it is.
- Listing a page's places answers the stored `links` and `spots` and the tags as they are, without parsing them, so what is stored must already be what a page may get: it is only ever written by `add` and `update`, after `normalize`.
- A place's `endDate` is only kept when it is after its `date`, so a place of one day has none, and the places are still sorted by `date` alone.
- A place's days are days where the place is, so every save of its days or coordinate also stores when they start and end as UTC seconds (`starts_at`, `ends_at`, `zones::span`), and whatever compares a place with a time reads those, never `date` and `end_date`: by the UTC day a streamer in Japan had yesterday's place as the current one until 9 in the morning. The place editor's clip suggestions are the exception, since they are asked for with days only, before there is a place.
- The time zone is looked up from the coordinate with `tzf-rs`'s `EmbeddedFinder`, which reads the bundled boundaries in place: `DefaultFinder` unpacks them into 40 MB of memory for a speed a save has no use for. A place at sea has the time of its longitude. The instants are not made again when a country changes its time zone, until the place is saved, and a newer `tzf-rs` and `chrono-tz` are what know the change.
- A place's `updated_at` is when it was added or last saved, set on every save even when nothing changed, since the dashboard's Save is the streamer saying the place has something new. Only `add`, `update` and publishing set it, never unpublishing, the ban, the verified flag or a migration. Publishing sets it since a place prepared earlier is new to the viewers the day it appears.
- A spot is never in `cell` or a tile: the shared map only knows a place's own coordinate. A link may be in a spot, by the spot's position in the place's `spots`, so a link naming a spot the place does not have is refused.
- The current place is one rule (`places::CURRENT`, latest `date` first and then the newest) for Moblin's list, the dashboard's label, the AI apps' `list_places`, the live place and the clips, and must stay so, since a streamer who sees the label expects the stream and its clips there. It is the published place whose days hold now where the place is, else a published one whose days start within half a day or ended within a day, never a private one. Those are no time zone margin: they keep a stream that starts the evening before or runs past midnight at its place, and the whole day after lets Moblin stretch yesterday's place when the streamer goes live the next day. Nothing picks the current place: the streamer changes it by changing the places' days.

### Links and pictures

- A place's links are stored as the streamer typed them and only checked for https, unlike a viewer's video link: they are the streamer's own, shown on their own map, and never go to Moblin.
- The backend looks no stored link up, except a linked Kick clip: Kick documents no player and no API for clips, so the place editor's save (not an import or a place from Moblin) reads the thumbnail's address out of the clip's page on kick.com (`og:image`) and keeps it as the link's `thumbnail`. Only a Kick clip keeps a `thumbnail`, and only an image at `clips.kick.com`, and what the client sends is dropped.
- A Kick thumbnail is looked up once: a save takes the one the place already has for the same link, or the one the editor's `kick-thumbnail` request found (`Api::kick_thumbnails`, in memory, emptied at 1000), within 10 lookups a minute per page. A clip without one is an ordinary link and is asked for again at the next save, and the first lookup that fails ends that save's lookups. The ones still without are looked up at every start (`add_kick_thumbnails`), a clip a second, without changing `updated_at` or telling the dashboard. It needs the Kick sign in, whose `--kick-sign-in-url` also moves the clip pages to the fake Kick.
- A place's `picture` is its own link, an image by its path's ending like the frontend's `attachment` tells one, so a change to one needs the other. A place always answers with its `picture`, null without one, since the frontend takes a place without the field as one from a backend before pictures.
- A saved null can't tell a removed picture from one never chosen, so links that are already there never bring a picture back: the place editor, not the backend, gives a place without a picture the thumbnail of a linked clip or video.
- The places from before pictures are queued once, in the migration that creates `unpictured_places`, and get theirs at start (`add_pictures`). A place the streamer saves leaves the queue, so the table must never be filled again.
- The place editor's suggested clips are the streamer's own Twitch clips from 14 hours before the place's first day to half a day after its last, in UTC, which covers every time zone since a place has no time. Twitch videos are never suggested, since Twitch deletes past broadcasts and their thumbnails with them.

### Moblin's places

- Moblin manages the places with its own requests over its WebSocket, never with the Moblin Cloud key in a request of another kind, and every one is answered, an unknown one with `unknownRequest` and a refused one with `error` and a sentence Moblin shows as it is. Nothing about the places is pushed to Moblin: it asks when the streamer opens the list.
- `getPlaces` answers 25 places from an offset with only what Moblin can change, and its `current` whatever the offset. It has no search: the list is for the place the streamer is at now, which is among the newest.
- `updatePlace` replaces everything Moblin shows of a place and keeps the rest, since Moblin is never sent it. A date left out is removed, so Moblin has to send the days it was given back.
- Moblin's I'm here and its place when going live read `current` and either stretch its days to today with `updatePlace`, when it is within 25 km, or make a published place dated today with `createPlace`, so a change to the current place's rule is a change to what they do.
- A place created in Moblin has the coordinate Moblin sent, which Moblin never sends from inside a privacy region, and the country tag of Moblin's country code from `country_codes.txt`, made with the frontend's `regionTag` rule like `countries.txt` and to be made again with it.

### The shared map

- A published place is also on the shared map of every streamer's places, with no setting of its own for it.
- The map is read as tiles of clusters (`Places::tile`), so neither an answer nor the work grows with the number of places: every read stops after a fixed number of rows, so a tile with many places is not exact. A cluster counts at most 100 places and lies among the first of them, a filtered tile only looks at the first 1000 places with its first tag in each cell, and the tags are counted over the first 5000.
- A place's `cell` is its Web Mercator position at zoom 20 with the bits of x and y interleaved, so a tile or a cluster's cell at any zoom is one range of it. It is set whenever the place is saved, and copied to its tags' rows so a tag's places in a tile are one range too.
- The list beside the map is read for the page's exact view (`Places::latest`), never for a tile, since a view of part of a tile can have none of its 50 newest. It is never kept by the backend, since a view is hardly ever asked for twice. Its `travelers` and `countries` are those of the places it reads anyway, its first 1000 and its latest, so they are not everything in a dense view, with `more` saying so.
- The countries' tags are read with `+tag`, so SQLite looks each place up once instead of once for every country, which was 40 times slower. The backend can't tell a country from a tag, so `countries.txt` lists the country tags, made with the frontend's rule (`regionTag` and `countryCode` in `data/places.ts`): a change to that rule needs the list made again.
- The backend has no today and does not know which places are planned: a tile asked for without days has every place. A place of several days is in every range it overlaps.
- Days are read by cell, where `places_cell_days` has the dates, so skipped places are never looked up in the table.
- The bars below the shared map (`Places::months`) count at most 100000 places, or the first 1000 with a picked tag like the tiles. They are counted by first and last month, so the page can count a place of several months once in a period.
- Tiles are kept in memory for 60 s, and a browser keeps them for 10 minutes (`Cache-Control`), so a published, unpublished, moved or removed place can take 11 minutes to reach a viewer. A filtered tile or one with days is never kept without places, so asking for made up tags or days can't push the real tiles out of memory, and a tile with a `from` is never kept at all, since those are the days a viewer picks.

### Tags and search

- Tags are lowercased and stored without a leading `#`, so the same tag matches across streamers, and they are rows in `place_tags` rather than a column, so a tile asked for with `?tag=` is an indexed lookup. At most 5 tags count in a tile, since each is one more lookup and one more variant of the statements.
- Tags and streamers are searched by how they start, never by what they contain, since only the start is a range of an index and the search is asked while a viewer types. Both look at the first 5000 matches.
- `tag_counts` has each tag's number of places on the map, kept by triggers on `place_tags` that also follow a changed `cell`, so nothing that adds, removes, hides or shows a place's tags has to count, and the search never suggests a tag only banned accounts or private places have.
- The streamer search only finds accounts with a published place, so it never lists who has no public map. SQLite only lowercases ASCII, so `display_name_key` has the display name lowercased by Rust: every statement that writes `display_name` has to write the key too, `change`'s `INSERT OR REPLACE` included, which would otherwise clear it.

### Live places

- A place is live while a Moblin of its account says it streams (the `live` event) and the place is its current one, which a private place never is. The backend only knows that Moblin streams, not where to, so the stream shown is the account's Twitch channel, or its Kick channel without one. Nothing about it is saved, so a restart forgets it until Moblin connects again. A disconnected Moblin is live for the minute it is kept `reconnecting`.
- A place is also live while its premium account's Twitch channel streams, whatever Moblin says, since a stream may come from something else, and what Twitch answers wins, as it has the title, the viewers and the thumbnail. Kick has no such check.
- `watch_live` asks Twitch's `/helix/streams` every minute (`--live-interval`), 100 accounts a request, only for the accounts with such a place and at most 500 of them, so a check never takes more than 5 requests of Twitch's rate limit. The statement names `identities_account`, since SQLite otherwise reads every Twitch identity once per account.
- The answer is kept in memory for `GET /places/live` and never put in the tiles, which browsers keep for 10 minutes. A request Twitch refuses keeps the last answer for its accounts, so a short outage does not end every stream.

### Added clips

- A premium account that turned `auto_clips` on gets its Twitch channel's featured and most viewed clips added to its published places, never to a private one, by `watch_clips`: every 15 minutes (`--clips-interval`) from a day before a place's days to a day after, and every 12 hours for 7 days after that. A clip goes to one place only, by when it was made, with the current place's rule.
- At most 500 accounts a round, spread over the round, so its at most 1000 requests stay far under Twitch's 800 a minute that the live check and the editor's lookups share.
- The added clips are a place's featured clips and then its most viewed ones, as many as its 10 links allow next to the streamer's own, which always keep their place. A title is cut to a link's 100 characters, since a longer description would stop the place from being saved.
- `place_auto_clips` remembers every added clip that is still added or that the streamer removed: a removed one is never added again, and a replaced one is forgotten so it can come back.
- A link is only the backend's while it is exactly the link it added. A save, and a round that finds it gone or changed, hands the clip over to the streamer for good (`removed`), also when it is the same link again. Only the backend's links are ever replaced.
- The place's picture follows the first added clip only while it is a remembered thumbnail, so a picture the streamer picked stays.
- The links are read and written in one transaction under the lock, so a place saved meanwhile keeps the streamer's edit. A save from an editor opened before a round still brings back what the round removed, as the streamer's.

### Backups

- A backup is one document of a page's places and settings, kept gzipped in `backups`. The backend makes every one itself and only restores its own: there is no download and no restore from a file, so a restore never has someone else's input to check, and nobody can bring in the id of a place another streamer removed.
- A new kind of data goes in as a field with a default, so older backups still restore, and the format version only rises when an older backend could not restore one right.
- A backup is taken before a change, never by a timer or by hand, and only when the page differs from its newest backup and that one is over a day old, so someone changing things all day can't push the kept backups out, the 3 latest and 10 for a premium account. The changes the backend makes on its own, like added clips and thumbnails, take none.
- A restore replaces the page's places and settings in one transaction and takes no backup first, since a backup of every restore would push the daily ones out. Places keep their ids, so shared links still work, and their `place_auto_clips` rows, so a clip the streamer removed is not added again.
- A backup is restored as it was saved, never checked like a save, or a place from before a rule, like a published place without a date, would come back changed or make every backup of the page impossible to restore.
- A restore never gives what the account may not pick now, a premium color or font or a paid feature turned on without a payment account. One with another currency is refused while tips, the wheel, effects or videos are on, like a save, since the streamer can turn them off and restore it then.
- The banner, the key, the payment accounts, premium, verified, banned, the assistants, the orders and what is in Moblin are not in a backup.
