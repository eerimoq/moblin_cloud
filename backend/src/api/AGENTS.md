# API

The router, `Api`, `Failure` and the session checks are in `../api.rs`; the handlers are here by feature, each with its tests.

## Access

- `page_user` loads the page's account once and merges the assistant's `Rights` over both platforms, the owner getting `Rights::all`. Handlers take the page's account and the rights from the `PageUser` instead of looking them up again.
- Pick the check that matches the route: `assistant()`, `watcher()`, `previewer()` or `editor()`.
- A control that answers with a picture of the stream, like `getVideoSourceSnapshot`, needs the preview permission too, or an assistant without it sees the stream anyway.
- Assistants are an allow list kept by hand; Moblin Cloud never asks Twitch or Kick who moderates a channel.
- The assistant tables hold platform user ids on both sides, never account ids, so a rename changes nothing and a channel's list survives unlinking and relinking it.
- `editSettings` covers the settings, banner and place routes; test sends and Send again are always allowed.
- `goLive` only limits going live: ending the stream is always allowed.
- Controls need `remoteControl: control`, except `sendMessage` and the requests that only read Moblin's settings (`Control::reads_only`), which `view` is enough for.
- Moblin decides what a secret is. The requests that carry stream, chat or widget settings (`getStream`, `createStream`, `updateStream`, `getChat`, `updateChat`, `getWidgets`, `createWidget`, `updateWidget`) have a `secrets` flag the backend always sets from the caller's `secrets` right, whatever the page sent: without secrets Moblin leaves them out of its answers, keeps its own values on updates and uses its defaults on creates. Moblin requires the flag, so a backend that sends it must be deployed before a Moblin that requires it is released. Moblins from before the flag ignore it and send everything, which is accepted since hardly anyone used their scene editor requests.
- `sendMessage` only needs `view`, and its `name` is always set to the caller's account name, whatever the page sends.
- An assistant's answers go through `without_payments`, and items in their recent list have no `provider`. `payable` is kept, so the dashboard can tell whether the page takes payments.
- An assistant saving settings keeps the page's currency, whatever the request says.

## Twitch extension

- Browsers may only call from the frontend's origin, and from the Twitch extension's `https://<client id>.ext-twitch.tv` when `--twitch-extension-client-id` is given. Never allow every origin.
- `GET /pages/twitch-id/{user id}` is for the extension, which only knows the channel's Twitch user id. The extension's JWT is not checked, since everything it reads is public.

## Streams

- The device, preview and `/account/pages/{id}/events` streams check the caller again every minute and close when it fails, so signing out everywhere, being removed or losing access ends an open stream. Those rechecks also keep the assistant active.
- A known device that is not connected gives a stream too, so an open device page never gets errors while waiting for its Moblin.
- `changes.rs` keeps a broadcast channel per page only while someone listens. `Change::Page` is for what the public page shows, `Change::Account` for what only the dashboard shows and `Change::Recent` for orders and deliveries.

## Controls

- `remote_control::Control` is Moblin's own requests; ids are parsed as UUIDs like Moblin decodes them.
- A control that changes the settings is followed by a `getSettings` while someone watches.
- The scene editor's scenes, widgets, media items and players are passed through as `serde_json::Value`, only checked for a UUID `id` in `Control::valid`, so the backend does not follow Moblin's settings types. A new `get*` request needs its key in `Control::answers`.
- A Moblin `error` to a scene editor, stream, chat or macros settings request means an unknown or taken id or a change Moblin's own views would not allow, so it is answered 409 `refused`.
- The log line names the request, never its body.
- No large files go through the backend or the remote control.

## Orders and sends

- Viewer order routes take `provider`, PayPal by default.
- The video queue and approving and rejecting are for every assistant, like test sends, though rejecting refunds. Skipping is a control and pausing is not, but both need `remoteControl: control`.
- Test videos skip the approval and the YouTube lookup, but test clips are looked up, since Moblin needs what the lookup answers.
- Test sends skip payment but run the same Moblin checks as paid ones, and are limited per page in memory (`Api::tests`). Test deliveries are not listed in recent.
- A captured order is kept 30 days, so that is the whole history of `recent`.
- `GET /account/pages/{id}/recent` without `kind` answers every kind in one request, which the dashboard and the Activity panel use on every `recent` event; `before` is only for paging one kind.
- The body of `POST /account/pages/{id}/monitor` is stored as it is, so the backend does not follow the layout format.

## Share

- `/share/<frontend path>` is the link the maps share, since the static frontend can't give a place its own preview. It answers every crawler and visitor the same page: the preview tags and a script sending the visitor on to the frontend's address, with `?place=` as its `#`. Never a meta refresh nor an `og:url` to the frontend, which Facebook and others follow to the frontend's own tags, and never a redirect told by the user agent. It always answers 200, since a 404 gets no card, with the streamer's or Moblin's preview for what it does not find.
- It only previews published places of accounts that are not banned, through the same lookups as the pages.
- The address it sends to is always the frontend's URL followed by the path, so a shared link can't lead anywhere else.

## Admin

`GET /admin/overview` is for the site operator, from `--admins` (a bare id is a Twitch one, and any other prefix is refused at start). Unfinished orders and pending deliveries are plain column counts, and no JSON is read.

The `/admin/sign-in` routes are admin only too, and change who may sign in, as are the `/admin/accounts` routes that find accounts, make them premium, verify them and ban them. They answer the new sign in state, or the new list of premium, verified or banned accounts, which the stats also carry, so the page needs no separate stream.
