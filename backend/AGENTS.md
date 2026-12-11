# Backend

One binary, `src/main.rs`. The routes and who may call them are in `src/api/AGENTS.md`.

Run a single test: `cargo test payments::tests::orders_survive_restarts`. The API's share `start_api_with`, the socket helpers and the fake PayPal, Stripe, Twitch and Kick servers in `src/api/tests/test_utils.rs` and the `fake_*.rs` beside it.

## General

- It stops on SIGTERM or Ctrl-C by finishing the requests in flight first, so a deploy never cuts a payment capture off between taking the money and saving the delivery. Streams that never finish by themselves end when the shutdown starts (`Api::stopping`).
- It does not start without `--backend-url` and `--frontend-url`, which have no defaults so a copy never points at cloud.moblin.app by mistake.
- Everything optional degrades rather than fails: without a platform's credentials its sign in answers 503.
- `--twitch-sign-in-url`, `--kick-sign-in-url`, `--paypal-url` and `--stripe-url` are for local development and the system tests only.
- SQLite in `database.rs` is shared by `Accounts`, `Pages`, `Orders`, `Deliveries` and `Counters`. Writes, and the reads a write in the same lock depends on, go through `Database::lock`. `counters::bump` takes a connection, for callers already holding the lock.
- Everything that only reads goes through `Database::read`, a second, read-only connection, so a read never waits for a write or holds one up. A statement that writes fails on it, also a `DELETE` or `UPDATE` with `RETURNING`. Never take it while holding `Database::lock`: an in-memory database has no second connection, so there it is the same lock.
- `CREATE TABLE IF NOT EXISTS` never adds a column to an existing table, so a new column is also added by `migrate` in `database.rs`, checked with `pragma_table_info` and given a default. The `DROP INDEX IF EXISTS accounts_page_id` is there because databases from before November 2026 have that non-unique index, and `CREATE INDEX IF NOT EXISTS` only checks the name, which is why the unique one is `accounts_page_id_unique`.
- Requests and the remote control traffic are counted in memory only, so a restart starts over.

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
- An order has 30 minutes to be paid, since a tip that late is no use on stream. That deadline, the settle, delivery retry and stream recheck intervals and the wait for Moblin to answer a control have hidden options (`--payment-deadline`, `--settle-interval`, `--delivery-retry-interval`, `--access-recheck-interval`, `--moblin-answer-timeout`, in seconds) only for the system tests to shorten, so production never sets them. Money a lookup finds taken past that is refunded instead of delivered (`refund_late`). A refund the provider refuses, from a streamer who connected PayPal before the `REFUND` feature was asked for, delivers late instead, and one whose answer was lost is retried every minute.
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
- Moblin never sends a close frame, as NWWebSocket's `disconnect()` only cancels the connection. So every disconnect of today's Moblin is kept `reconnecting` for a minute: it keeps its place and wheel, gets no requests and counts towards the 5 devices. A close of code 1000 ends the session at once.
- A device is told apart by the `streamerId` of `identify`, Moblin's per install id. One without it and a sixth device of a page are answered `identified` with an `error` result, so Moblin keeps retrying, before the socket is closed.
- Moblin pushes status only while a page is open: the first watcher sends `startStatus` and the last one's guard `stopStatus`. The periodic event only carries `topRight`, so `poll_status` sends `getStatus` every 5 s for the rest.
- A `Monitor` outlives the device's sessions, so watchers keep it when the device reconnects, and a device connecting while watched is sent the requests again (`resume_watching`). The preview works the same way apart from the status monitors.
- Moblin's `identify` carries an `appAttest` the backend ignores: whoever has the Moblin Cloud key may connect, with any client.
- Older Moblins answer empty settings, push nothing and ignore the controls, and their settings have no `moblinCloud`.
- Moblin never reports its tally, so the session keeps the last one shown through the backend for the device list, and a change is an `account` change. Moblin hides it whenever the connection drops, so a device connecting again while its session lingers is sent it again, and it is forgotten with the session.
- A new Store icon in Moblin needs a row in `icons.rs`, or the backend ignores it. The page plays an effect's sound from the frontend's `public/effects/<id>.mp3`, copied from Moblin's `Alerts.bundle`, so a new row in `effects.rs` needs its file there. Moblin only plays the ones in its `allBundledAlertsMediaGallerySounds`, by the name in `effects.rs`.

## Sign in and accounts

- Session, viewer (`viewer:`) and link (`link:`) tokens are signed the same way and none is accepted as another. A session is only accepted while its generation matches the account's `sessions` counter.
- `signed_in` also accepts a session whose account id is a Twitch user id, from before the ids were renamed, so renaming signed nobody out.
- The sign in state must match the `moblin_sign_in_state` cookie, so a callback URL only works in the browser that started it.
- A link's callback touches no account: the Account page posts the token with its session, so a callback link handed to someone else links their own identity to their own account. Nothing is ever merged: an identity of another account is refused.
- mobtop's code from `port` and `challenge` is traded for the session with the verifier, so neither another program that gets the code nor a website that started the sign in can use it.
- The Connect `url` never has the code, so a link someone sends can't fill it in.
- An account's last identity can't be unlinked, nor one that would leave only unconfigured platforms, since those can't sign in.
- The Moblin Cloud key is only used by Moblin's WebSocket and only leaves the backend in the signed in account. The page id is public, unrelated to the key, and stays when the key is replaced.
- Every account has a name (`handle`), which is the address of its overview at `/<name>` with the tip page and travels under it. `/twitch/<login>` and `/kick/<login>` keep working beside it. A new account gets its first login as name, or the closest free one (`free_handle`: other characters become underscores, a number is added when it is taken or reserved), and nothing else ever sets it but the streamer, who can change it but not remove it: a later rename on the platform and a linked second platform change nothing. The column stays nullable since SQLite can't add `NOT NULL` to an existing one, so `migrate` names every account without a name at each start, the exact logins first, Twitch before Kick, so no account loses its own login to another's number. It is set with its own `UPDATE`, never through `change`, whose `INSERT OR REPLACE` would delete the account that has the name instead of failing. A reserved name is answered as taken, so the list of the frontend's paths is not told apart from accounts.
- The streamer's pages call them by the account's display name, or by its name while it has none, never by a Twitch or Kick name, so the pages say the same whichever platform's address they were opened through. Only the streamer sets the display name, and it is not unique. The handle and the display name are saved together, in one request and one transaction, so a refused handle never leaves half of what the streamer saved. The dashboard calls the signed in account and an assisted streamer the same. An assistant stays their Twitch or Kick name in the assistant list, among a device's watchers and on `sendMessage`, since that name is the one the streamer added and a display name is anything its owner types. For the same reason the shared map shows the handle beside a display name. The admin page finds accounts by handle only and lists them with their display name and their identities, which are the verified part. Test sends and the Stripe account still go by the first identity's name (`Account::name`).
- Starting to connect PayPal needs a session issued in the last 10 minutes.
- Deleting an account never touches PayPal or Stripe accounts.
- Only allowed accounts (`access.rs`) is turned on from the admin page, not by an option, so a self-hosted copy changes it without a restart. While on, an account signs in when any of its identities is allowed. Admins always can, so the admin is never locked out. Premium accounts are not allowed automatically.
- The first time it is turned on, every identity that exists then is allowed, so turning it on cuts no one off. Later times allow no one new, so turning it off and on again doesn't bring back people the admin removed.
- A refused sign in creates no account, only a request the admin page lists. Removing an identity ends its account's sessions through `signed_in`, but the page, its orders and its Moblin keep working, so it never breaks a stream in progress.
- Verified is the account's `verified`, set on the admin page only, and all it does is show visitors a blue check: nothing is allowed or refused by it. It stays when the streamer changes the handle or the display name, which was decided to keep it as simple as premium, so an admin takes it away from an account that misuses it. Like `banned` it has to be in `COLUMNS`, or `change` clears it.
- A verified account's places have `verified` set too, copied when the account is verified and when a place is added, so a tile asked for with `?verified=true` is one range of the partial index `places_verified_cell` and its work does not grow with the places of everyone else. With a tag it is the verified ones among the first 1000 places with the tag, and the latest places among the 5000 newest anywhere are filtered after that limit, like the tags. A tile's `tags` are the same with and without it. Verifying forgets the kept tiles, but a browser keeps its own for 10 minutes.
- A ban is the account's `banned`, set on the admin page, and never an admin's, so the admin is never locked out. It is on the account rather than on its identities since a banned owner can't sign in, so can neither delete the account nor unlink an identity to start over with it. An identity that was never linked can still make a new account.
- A banned account is only found by its id (`get`), for the admin page and `signed_in`: every lookup by page, handle, login or Moblin Cloud key leaves it out, so its pages are not found, it takes no orders, its assistants are refused and its Moblin's socket is answered like an unknown key. A new lookup of accounts for anyone but the admin needs `NOT banned` too. The handle stays taken.
- `banned` has to be in `COLUMNS`, or `change`'s `INSERT OR REPLACE` clears it, for example when PayPal's webhook disconnects a banned account.
- Banning and lifting a ban both end the account's sessions, so a session from before the ban never comes back.
- A banned account's places and their tags have `cell` -1, which no tile's range has, so they leave the shared map without the tiles joining the accounts. Not `NULL`, which `migrate` fills in at every start. Lifting the ban sets the cells again. The places still count in `tag_counts`, so the tag search can suggest a tag that only a banned account has.
- An order of a banned page that is not yet `capturing` is refused as expired, so no money moves after the ban. One already `capturing` settles as always: money the provider took becomes a delivery, which waits for a Moblin that can't connect and is given up after 7 days, or delivered if the ban is lifted before.

## Subscribers

- Spins without a payment are only those of Twitch and Kick subscribers and the streamer's and assistants' own tests.
- They need a linked identity on a configured platform, whatever the settings say (`linked_tiers`).
- Viewer sign in creates no account. The token lasts 24 hours, since the tier is a snapshot.
- Allowances are keyed by `Viewer::key` so the two platforms' numeric ids never collide, and are counted in one transaction per UTC month.
- Kick's check is an unofficial website API. A failed check grants nothing and tells the viewer, rather than saying they are not subscribed.

## Pages and images

- The currency only changes while tips, the wheel and effects are all off, so their amounts never silently switch currency.
- Each `Feature` has `enabled` next to its values, so turning one off keeps them. It defaults to true, so settings saved before the flag are on.
- Only premium accounts upload a banner and pick a font or custom color. Premium is a flag on the account set on the admin page, and admins only have it when made premium there too. Taking it away keeps what they have and only stops new choices.
- `banner` re-encodes every upload, so nothing but pixels is kept.
- A map place's links are stored as the streamer typed them and only checked for https, unlike a viewer's video link: they are the streamer's own, shown on their own map, and never go to Moblin. The backend looks none of the stored ones up. The clips and pictures suggested in the place editor are the streamer's own Twitch clips around the place's days and the thumbnails of those and of the clips linked in the form, looked up with the Twitch sign in's app, and only become links or the place's picture when the streamer adds and saves them. A window from half a day before the place's first day to half a day after its last covers every time zone, since a place has no time. A place's `endDate` is only kept when it is after its `date`, so a place of one day has none, and the places are still sorted by `date` alone. Twitch videos are never suggested, since Twitch deletes past broadcasts and their thumbnails with them. A place's `picture` is its own link, an image by its path's ending like the frontend's `attachment` tells one, so a change to one needs the other. A place always answers with its `picture`, null without one, since the frontend takes a place without the field as one from a backend before pictures. A place from before pictures got its first linked image as its picture when the column was added, which is what the maps showed then.
- A place may have spots, each a coordinate with an optional name, and a link may be in one, by the spot's position in the place's `spots`, so a link naming a spot the place does not have is refused. They are a JSON column like the links, saved whole with the place. A spot is never in `cell` or a tile: the shared map only knows a place's own coordinate, and the spots are only read with the place.
- The map has no on and off: it is public once it has a place, which is what the profile's `map` says.
- A place is also on the shared map of every streamer's places, with no setting for it either. That map is read as tiles of clusters (`Places::tile`), each with its 50 newest places for the list beside the map, so an answer never grows with the number of places. Neither does the work: every read of a tile stops after a fixed number of rows, so a tile with many places is not exact. A cluster counts at most 100 places, which the page shows as 100 or more, and lies among the first of them, with the box around those, which the page zooms to when it is clicked. The newest places are those of the tile's first 1000 and of the 5000 newest anywhere, a filtered tile only looks at the first 1000 places with its first tag in each cell, and the tags are counted over the first 5000. A place's `cell` is its Web Mercator position at zoom 20 with the bits of x and y interleaved, so a tile or a cluster's cell at any zoom is one range of it. It is set from the latitude and longitude whenever the place is saved, and copied to its tags' rows so a tag's places in a tile are one range too.
- A tile asked for with `from` or `to` only has the places of those days: the ones that started by `to` and had not ended before `from`, so a place of several days is in every range it overlaps. A place without a date is in a tile with only a `to`, never in one with a `from`. A tile asked for with `after` only has the places that start after that day, so a place of several days that has started is not planned any more. The backend has no today: the page asks for the visited places with `to` and the planned ones with `after`, and a tile asked for with none of them has every place, which is what a page from before the days asks for. The days are checked inside the row limits, so many planned places never hide the visited ones, except the first 1000 with a tag, which are counted before their days. So a read no longer stops after a fixed number of rows when few places have the days. The planned places are few, so a tile with an `after` is read by date (`places_date_cell`, which the statement names, since nothing tells SQLite they are few) and its work grows with the planned places only. Any other days are read by cell, where `places_cell_days` has the dates, so the places that are skipped are never looked up in the table, and a tile's tags are counted from its places rather than from every tag in it. A tile with an `after` has its soonest 50 places instead of its newest, in that order, like the page lists them. A tile up to a day or after one is its own kept tile, two a day for all viewers, and like a filtered one it is never kept without places, since any day can be asked for. A tile with a `from` is never kept: those are the days a viewer picks, and the kept tiles are all dropped when there are too many.
- A place's tags are lowercased and stored without a leading `#`, so the same tag matches across streamers on the shared map, and they are rows in `place_tags` rather than a column, so a tile asked for with `?tag=` is an indexed lookup. A tile asked for with several only has the places with all of them, and at most 5 count, since each is one more lookup and one more variant of the statements. A filtered tile without places is never kept, so asking for made up tags can't push the real tiles out of memory. A tile's `tags` are the 20 most used in it whatever tag was asked for, so the viewer can switch. Tags are searched by how they start, never by what they contain, since only the start is a range of `tag_counts` and the search is asked while a viewer types. `tag_counts` has each tag's number of places, kept by triggers on `place_tags`, so nothing that adds or removes a place's tags has to count. The search looks at the first 5000 tags with that start, in alphabetical order, so it does not grow with the number of places either. The streamers are searched the same way, by how their handle, login or display name starts. The display name is anything in any case, and SQLite only lowercases ASCII, so `display_name_key` has it lowercased by Rust like the searched text. Every statement that writes `display_name` has to write the key too, `change`'s `INSERT OR REPLACE` included, which would otherwise clear it.
- The shared map's streamer search only finds accounts with a place, so it never lists who has no public map. It goes by how the account's name or a Twitch or Kick login starts, never by the name shown or by what they contain, since only those starts are ranges of an index, and it looks at the first 5000 of each, like the tag search.
- Tiles are kept in memory for 60 s, and a browser keeps them for 10 minutes (`Cache-Control`), so coming back to the shared map asks for nothing. So a new, moved or removed place, also one removed with its account, can take 11 minutes to reach a viewer who has seen that tile, also after a reload.
