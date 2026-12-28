# Chat settings

A copy of Moblin's chat settings (everything under `Settings/Chat/`) in the phone replica's Settings panel. `scripts/moblin_ports.json` says what each file ports; see `just moblin-drift` in the root `AGENTS.md`.

- The chat is one object, fetched with `getChat` when the page opens and edited as a local draft (`store.ts`, on `../settingsStore.ts`, which the macros settings share) that syncs like the stream settings: after a change, then at most once a second, one request at a time, retrying a failure to reach Moblin after 5 s. A refetch while there are unsynced edits keeps them.
- `updateChat` replaces the whole chat and Moblin applies each changed field with the side effects of its own views, so the forms only edit the draft. Moblin answers `error` for a value its views would not take (a slider out of range, an alias or replacement breaking its rules, an empty custom command name, a tier or cooldown not in the pickers, ids used twice), which the backend turns into 409 and the store answers by taking Moblin's chat.
- Only what changed is validated, against the old item with the same id or a new one's defaults, since Moblin's own defaults break its rules: a new alias is `!myalias` → `!moblin`, one word too short. Nicknames, aliases and custom commands are therefore created filled in, on a create page like Moblin's sheets.
- Moblin keeps its own values of what its chat settings views do not show, whatever the request says: the predefined messages and their filter, the activity feed height and the first time chatter and new follower toggles.
- The TTS.Monster token, the ElevenLabs key and the AI command's base URL and API key only reach the owner and assistants with the Secrets permission; for the others Moblin leaves them out and keeps its own on updates (see `backend/src/api/AGENTS.md`), so their rows show Hidden.
- Assistants with only `view` access read the chat but change nothing, like the stream settings.
- A Moblin from before alias ids sends aliases without them, so `normalizeChat` derives them from the index. That Moblin ignores the ids sent and replaces all aliases.
- `normalizeChat` fills missing keys with Moblin's decode defaults, which are not always those of a new object (a decoded filter is enabled, a new one is not), and keeps any field it does not know, so a newer Moblin's settings survive an update.
- A Moblin without `textToSpeechSharedChat` and `textToSpeechFilterMentionsOnlyAtStart` ignores them, so their toggles are back on the next refetch there.
- A Moblin without the requests answers `getChat` with `unknownRequest`, which the backend answers 409 like a refusal. Nothing else refuses `getChat`, so the store says that this Moblin can't be configured remotely.

Left out on purpose:

- Reload emotes and a nickname's Test button, which are actions on the phone, not settings.
- Picking TTS.Monster and ElevenLabs voices, which needs their APIs, like in the alerts widget. A voice picked on the phone is shown and kept.
- The shortcuts to the streaming platforms and emotes, which are in the stream settings.
