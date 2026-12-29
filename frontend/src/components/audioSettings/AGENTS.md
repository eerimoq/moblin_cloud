# Audio settings

A copy of Moblin's Settings > Audio (`AudioSettingsView.swift`) in the phone replica's Settings panel. `scripts/moblin_ports.json` says what each file ports; see `just moblin-drift` in the root `AGENTS.md`.

- The page edits Moblin's `SettingsAudio` as it stores it, as a local draft (`store.ts`, on `../settingsStore.ts`) that syncs like the chat settings. `updateAudio` takes the whole audio and Moblin applies each changed field with the side effects of its own views.
- Moblin answers `error` for an output gain out of its slider's range and for an output channel changed while live or recording, which the backend turns into 409 and the store answers by taking Moblin's audio.
- The audio mixer is turned on in Moblin's debug settings, which the protocol does not say. Only with it on does Moblin take a change of `mixerChannels` and `mixerSampleRate`, not while live or recording, and 44100 only with AAC.
- The output channels are stored from 0 with -1 for none, and shown from 1 with 0 for none like Moblin's view (`shownOutputChannel`). Their rows are disabled while live or recording, like in Moblin.
- The mics are left out on purpose: their delays, gains, mutes and priority, and with them the audio mixer's page. A stored mic is mostly Moblin's own bookkeeping of hardware, so it is not sent, and the requests for it wait until the audio mixer is the only way Moblin handles mics. Also left out: picking the mic (the Mic quick button's `setMic`) and the input gain, which is the current mic's state and not a setting.
- With the mixer on Moblin moves the output gain to the mixer's page, so it is shown here either way.
- `bluetoothOutputOnlyMigrated` is Moblin's own and is sent back as it came.
- Assistants with only `view` access read the audio but change nothing. Nothing in it is a secret, so there is no `secrets` flag.
