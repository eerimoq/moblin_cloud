# Macros settings

A copy of Moblin's Settings > Macros (`MacrosSettingsView.swift`) in the phone replica's Settings panel. The Macros quick button's panel stays the plain run and stop list, like Moblin's. `scripts/moblin_ports.json` says what each file ports; see `just moblin-drift` in the root `AGENTS.md`.

- All macros are one list, fetched with `getMacros` and edited as one draft, synced by `../settingsStore.ts` like the chat settings. Moblin takes one macro at a time, so `store.ts` turns what differs from the synced list into requests in an order Moblin accepts: `deleteMacro` first, since a name is free only once its macro is gone, then `createMacro` before `updateMacro`, since an action can only pick a macro Moblin has, and `setMacrosOrder` last, since it must name every macro. Each request Moblin took is remembered, so a retry after losing Moblin does not create a macro twice.
- Two edits that only work together are refused, like two macros swapping names or two new macros running each other, unless they are synced apart.
- Moblin 41.3 and newer refuse an action with a field its function does not use, even one that is `null`, so only the function's own fields are sent.
- `patchMacro` is not used: nothing else edits a macro's fields while the page does.
- Moblin keeps the actions whose ids it knows and updates them in place, so a running macro keeps running through an edit, and stops a deleted macro, like deleting it on the phone.
- Moblin answers `error` for what its views would not take: an empty or taken name, a repeat count outside 1 to 1 000 000, a zoom under 0.5, a delay outside 1 to 60 s, actions to run outside 1 to 10, ids used twice, and a newly picked scene, auto scene switcher, gimbal preset, sound, macro, DJI device or filter it does not have. Only what changed is checked, so a reference left by deleting a scene on the phone is kept. The backend turns the error into 409 and the store takes Moblin's macros.
- The pickers' items come from where the protocol has them: scenes and auto scene switchers from `settings`, gimbal presets from `state`, DJI devices from `getEditorOptions` and sounds from `getAlertsMediaGallery`.
- Run and Cancel send `startMacro` and `stopMacro`, and wait until Moblin's `state` lists the macro, which a new one is not before it is synced. Moblin's Finished is not in the protocol, so it is not shown.

Left out on purpose:

- The trading card at the top, which is a picture.
- Managing My sounds from the sound picker, which is in the scene editor's alerts widget.
