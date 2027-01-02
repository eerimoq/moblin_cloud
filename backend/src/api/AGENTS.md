# API

The router, `Api`, `Failure` and the session checks are in `../api.rs`; the handlers are here by feature, each with its tests.

## Access

- `page_user` loads the page's account once and merges the assistant's `Rights` over both platforms, the owner getting `Rights::all`. Handlers take the page's account and the rights from the `PageUser` instead of looking them up again.
- Pick the check that matches the route: `assistant()`, `watcher()`, `previewer()` or `editor()`.
- A control that answers with a picture of the stream, like `getVideoSourceSnapshot`, needs the preview permission too, or an assistant without it sees the stream anyway.
- Assistants are an allow list kept by hand; Moblin Cloud never asks Twitch or Kick who moderates a channel.
- The assistant tables hold platform user ids on both sides, never account ids, so a rename changes nothing and a channel's list survives unlinking and relinking it.
- `editSettings` covers the settings, banner and place routes; test sends and Send again are always allowed.
- The `/account/backups` routes are only for the signed in account's own page, so an assistant and an AI app never list or restore a backup: a restore rewrites every place and the settings, and its preview names the unpublished places.
- A handler that changes places or page settings calls `backup_before` after its access check, and the functions it shares with the AI apps and Moblin do not, since only the caller knows whose change it is.
- `goLive` only limits going live: ending the stream is always allowed.
- Controls need `remoteControl: control`, except `sendMessage` and the requests that only read Moblin's settings (`Control::reads_only`), which `view` is enough for.
- Moblin decides what a secret is. The requests that carry stream, chat, location, ingests or widget settings (`getStream`, `createStream`, `updateStream`, `patchStream`, `getChat`, `updateChat`, `patchChat`, `getLocation`, `updateLocation`, `patchLocation`, `getIngests`, `updateIngests`, `patchIngests`, `getWidgets`, `createWidget`, `updateWidget`, `patchWidget`) have a `secrets` flag the backend always sets from the caller's `secrets` right, whatever the page sent: without secrets Moblin leaves them out of its answers, keeps its own values on updates and uses its defaults on creates. Moblin requires the flag, so a backend that sends it must be deployed before a Moblin that requires it is released. Moblins from before the flag ignore it and send everything, which is accepted since hardly anyone used their scene editor requests.
- `sendMessage` only needs `view`, and its `name` is always set to the caller's account name, whatever the page sends.
- An assistant's answers go through `without_payments`, and items in their recent list have no `provider`. `payable` is kept, so the dashboard can tell whether the page takes payments.
- An assistant saving settings keeps the page's currency, whatever the request says.

## Going live

- A Mobcam stream with `autoGoLive` starts by itself, so turning it on needs Go live like `setLive`, in `send_control` for the dashboard and the AI apps alike. `updateStream` carries the whole stream, so the saved one is asked for first: one that already had it on is still changed without Go live.
- `setStream` needs Go live too, since the stream switched to may be one that starts by itself.

## AI apps

- `mcp.rs` is the MCP server and `oauth.rs` the sign in to it. A tool goes through the same functions as the dashboard's route, never around their checks, with the caller's `Rights` narrowed by what the app was allowed.
- An app's token only opens `/mcp`, and a session never does: `session_of` refuses every other token's prefix, so a new kind of signed token needs its prefix in `OTHER_TOKENS`.
- Moblins before 40.1 ignore the `secrets` flag for widgets, so widgets that come with keys are refused to an app without secrets. They are not stripped, since saving them again would then clear the keys.
- Changes are merged into the saved value instead of replacing it, since an AI leaves out what it does not mean to change. For Moblin's scenes, widgets, streams, macros, ingests and chat, audio, display, camera and location settings Moblin does the merging: the changes are sent as they are in a patch request, never fetched and merged here, so nothing changed on the phone meanwhile is overwritten. A new entry in a list whose entries have ids must come with an id, which the tool descriptions say, since Moblin refuses the patch otherwise.
- The page's settings and places are merged here, so `update_page_settings` and `update_place` wait for each other per page, or the later one would save what it read before the earlier one was saved. A change made in the dashboard at the same moment can still be lost.
- What viewers wrote is given with a note that it is not instructions. That does not stop every AI from following it, which is why an app only gets Read until more is picked.
- What an app may do is named and works like an assistant's permissions: `remoteControl`, `goLive`, `preview`, `editSettings`, `secrets` and `moderate`.
- `secrets` is off unless picked, since the AI company gets the stream keys it reads and a viewer's text an AI follows can make it show them on the stream or change where it goes. Like an assistant's it needs `view`, and an assistant's app only gets it when both the assistant and the app have it. A change to a secret without it is ignored by Moblin and answered as done, so the schemas mark those fields secret and the tools say what `maySeeSecrets` in `list_pages` means.
- `preview` only gives `get_frame`, one picture a call, never the preview stream or `getVideoSourceSnapshot`. It is off unless picked, since a picture can show where the streamer is and goes to the AI company, and it needs `view` like the dashboard's preview. The picture is the next one Moblin sends, so an app never gets an old one while someone else watches, and the last one only when none comes in time.
- An assistant's app needs the streamer's `aiApps` permission, off at first, before it sees anything of the page, since the assistant's AI company gets what it reads. After that it may do what both the assistant and the app may.
- Starting a stream is only behind Go live as long as no macro action can start one. Moblin has none today.
- An app gets the addresses of the tip page, the travels map and published places, to show as links or send in chat. An unpublished place never gets one, since its address would say that it exists, and the dashboard's address is only given for the app's own page.
- `play_effect`, `spin_wheel` and `play_video` are the dashboard's test effect, spin and video, within the page's same test limit, so an assistant's app sends them whatever the assistant's remote control is. The app itself needs `remoteControl: control`, since every viewer hears and sees them and an app only gets Read until more is picked. They take no message, since the text would be the AI's.
- `play_video` plays the link the AI gives without approval, like every test video, so a viewer's text an AI follows can put any video on the stream. It is `Destroys` for that, and the streamer's only guard is not picking Control.
- The location settings' secret is the privacy regions, which are where the streamer is. The location tools also take `privacyRegions` out of what Moblin answers and out of the changes sent, and their requests never have the `secrets` flag, also for an app with the secrets permission.
- `get_schema` answers the files in `schemas/`, which say what Moblin's scenes, widgets, streams, macros, ingests and chat, audio, display, camera and location settings hold so an AI does not guess. They are only ever told to the AI, never used to check or change a request, so the backend still passes Moblin's settings through without following them. The exception is a new widget's type, since Moblin takes one without a type for a text widget. They are written by hand from Moblin's Swift settings, with the secrets marked secret and without the access tokens and Moblin's own state, and `scripts/moblin_ports.json` maps them to it, so `just moblin-drift` says when they are behind.
- The schemas of the page's settings and of a place (`pageSettings` and `place`) are not Moblin's, so they are written in `mcp.rs`, with the currencies, accents and fonts from `pages.rs`, and their limits are the ones `normalize` checks, so a change to one needs the other. `get_schema` only needs Read for them, since an app with Edit settings and no remote control changes both.
- An argument only some kinds of a tool use, like `start_channel_event`'s, says which kinds and its limits on each platform in its own description, so an app's first call is within them instead of learning them from the error.
- The editor options are answered without `webRemote`, since it has the phone's addresses on its network, and with the fonts and voices as kinds of their own, since they are most of the answer and an app rarely needs them.
- `set_tally` only takes the Tally panel's three tallies, since any other message would be the AI's text on the streamer's phone.
- Moblin matches a patch's list entries by the exact text of their ids, which it encodes in upper case, while AI apps make up lower case UUIDs, and an entry it does not match is a new one with defaults for what the patch leaves out. So the changes of `update_item` and `update_settings` have every UUID made upper case, except a `streamKey`, which is the streamer's own text.
- An older Moblin ignores a Moblin Cloud widget pick with an unknown id or a widget of the wrong type without an error, so `set_moblin_cloud_widget` checks the id and type against Moblin's widgets first, or it would answer that it is done.
- A tool that can lose, end or publish something is `Destroys`, also when it only changes a value, since AI apps may use that mark to decide when to ask the user. It is only a hint, never a check.
- `start_channel_event`, `set_chat_mode` and `moderate_user` are the actions of Moblin's moderation quick button, all sent as `platformAction`. They are three tools since their risk and permission differ: every viewer sees an event and an app can't end it, a chat mode is harmless and easy to undo, and moderating needs its own permission. An event's title, options and message may be the AI's text, unlike a tally's, since the streamer picks Control for the app.
- `moderate` is off unless picked, since a viewer's text an AI follows can ask to be made a moderator or to have someone banned. `send_control` refuses it for an assistant, also from the dashboard's route, since an assistant moderates with their own account.
- The names of channels and users are checked to be only a name, since Moblin puts them in the addresses it asks Kick.
- A platform action that is not answered in time may still have been done on the platform, so its error says to look before trying again. They wait 15 seconds, since Moblin asks the platform before it answers.
- Tool calls are limited to 60 a minute per account over all its apps. That is the only limit, on purpose.
- Tool calls are logged by name, never with their arguments.
- Tool calls are counted per tool and `kind`, by the tool's current name. A name that is no tool counts as `other`, and a `kind` only when the tool's schema lists it, since both are the app's text and would otherwise grow the counts without end. Nothing else of a call is counted, so the admin page never says which account or app called.
- rmcp's check of the `Host` header is off: it is against DNS rebinding of servers without sign in, and every call here needs a token.
- Models pick the wrong tool more often above some 30 to 50 tools, so a new feature is first a new `kind` or field of a tool that is there, and only a new tool when its arguments, permission or risk differ. Never merge reading with changing, tools that need different permissions, or a `Destroys` tool with a harmless one, since the app only sees one permission and one mark per tool. A test limits the number of tools and the size of their list.
- A kind's own rules are answered by `get_schema` next to its fields, so they only cost an app that changes that kind: a kind of settings' are in `SETTINGS`, a scene's, stream's and macro's in `SCENE_RULES`, `STREAM_RULES` and `MACRO_RULES` and a widget's in `WIDGET_RULES`. A tool's description only has what every kind shares. What can't be undone or interrupts a stream is in the description too, since an app may skip `get_schema`.
- An error about the wrong Moblin lists the page's Moblins with their device ids, since an app that gave a name would otherwise need `list_pages`, a whole turn of its model, before it can try again. A Moblin is never matched by its name.
- `get_status` has no lists of what can be selected: they were most of its answer and only needed before a `select`, so `list_items` has them by `select`'s kinds. Its state names what is selected instead of only giving the id, so an app need not list a kind to say what is used.
- `get_status` passes Moblin's status on as Moblin sends it, so its description explains the texts an app can't read from their names, like `flame`, and `audioInfo` is left out, since `audioLevel` says the same in words.
- `OLD_NAMES` are the names tools had before they were merged, for apps that hold an old tool list. They are never listed, and can be removed once the logs, which have the name as it was called, no longer show them.
- An argument that is not in a tool's schema is refused, except by tools that take none, like `list_pages`. Ignoring `pageId` instead of `page` would do it to the streamer's own Moblin and answer that it is done.
- A tool for several kinds of items or settings, like `create_item`, `update_item` and `update_settings`, only takes arguments that every kind has. What only one kind needs goes in its item or changes, or is a step of its own, like adding a new widget to a scene with `update_item`.
- `update_place` refuses a field a place does not have, like `public`, for the same reason: merged in, it would be dropped and answered as saved.
- A tool with nothing to tell answers `Succeeded.` and a failed one is an MCP error, never a `done` field, since an AI did not trust that its change was saved and read it back. A change that is not saved must therefore fail, or its tool's description must say so, like for the secrets.
- An error is all an AI has to go on, so it names the argument and where the right value comes from. Where the dashboard's sentence does not help an app, `mcp.rs` puts its own in place of it and keeps the reason: Moblin's refusals name their causes instead of saying to reload, and an invalid place adds the coordinate and date rules the place editor can't break.
- An app's client id is its signed registration, so registering stores nothing. A client id that is an address is fetched, only over https from public addresses, without redirects and pinned to the address that was checked, or anyone could make the backend ask its own network.
- The connect page shows the address the code is sent to, since an app picks its own name.
- A refresh token used again within a minute answers, since apps retry a lost answer. Later it means the token leaked, so the app is disconnected.

## Browsers

- Browsers may only call from the frontend's origin. Never allow every origin.

## Streams

- The device, preview and `/account/pages/{id}/events` streams check the caller again every minute and close when it fails, so signing out everywhere, being removed or losing access ends an open stream. Those rechecks also keep the assistant active.
- A known device that is not connected gives a stream too, so an open device page never gets errors while waiting for its Moblin.
- `changes.rs` keeps a broadcast channel per page only while someone listens. `Change::Page` is for what the public page shows, `Change::Account` for what only the dashboard shows and `Change::Recent` for orders and deliveries.

## Controls

- `remote_control::Control` is Moblin's own requests; ids are parsed as UUIDs like Moblin decodes them.
- A control that changes the settings is followed by a `getSettings` while someone watches.
- The scene editor's scenes, widgets, media items and players are passed through as `serde_json::Value`, only checked for a UUID `id` in `Control::valid`, so the backend does not follow Moblin's settings types. A new `get*` request needs its key in `Control::answers`.
- A Moblin `error` to a scene editor, stream, chat, audio, display, camera, location or macros settings request means an unknown or taken id or a change Moblin's own views would not allow, so it is answered 409 `refused`.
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

`GET /admin/overview` is for the site operator, from `--admins` (a bare id is a Twitch one, and any other prefix is refused at start). Unfinished orders and pending deliveries are plain column counts, and no JSON is read. It also counts the rows of every table, on a reader so no write waits for it, so its cost grows with the tables: it is only asked for when an admin loads the page, never streamed.

The `/admin/sign-in` routes are admin only too, and change who may sign in, as are the `/admin/accounts` routes that list and find accounts, make them premium, verify them and ban them. They answer the new sign in state, the new list of banned accounts or, for premium and verified, the new account counts, all of which the stats also carry, so the page needs no separate stream. The premium and verified accounts themselves are only listed 10 at a time, like all accounts, so neither the stats nor an answer grows with them.
