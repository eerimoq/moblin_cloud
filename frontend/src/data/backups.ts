import { language, t } from "../i18n";
import { call, post } from "./backend";

export type BackupCause = "streamer" | "assistant" | "app" | "moblin";

export type Backup = { id: string; at: number; cause: BackupCause; places: number };

type Names = { count: number; names: string[] };

export type BackupChanges = {
  added: Names;
  removed: Names;
  changedCount: number;
  changed: { name: string; fields: string[] }[];
  settings: string[];
};

export type Backups = { backups: Backup[]; kept: number };

export const fetchBackups = (session: string) => call<Backups>("/account/backups", session);

const backupPath = (id: string, rest: string) =>
  `/account/backups/${encodeURIComponent(id)}${rest}`;

export const backupChanges = (session: string, id: string) =>
  call<BackupChanges>(backupPath(id, "/changes"), session);

export const restoreBackup = (session: string, id: string) =>
  call<void>(backupPath(id, "/restore"), session, post());

export const causeText = (cause: BackupCause) =>
  ({
    streamer: t("Before a change by you"),
    assistant: t("Before a change by an assistant"),
    app: t("Before a change by an AI app"),
    moblin: t("Before a change from Moblin"),
  })[cause] ?? cause;

const timeFormat = new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short" });

export const backupTime = (at: number) => timeFormat.format(new Date(at * 1000));

const fieldText = (field: string) =>
  ({
    name: t("name"),
    position: t("position"),
    date: t("date"),
    text: t("text"),
    picture: t("picture"),
    links: t("links"),
    spots: t("spots"),
    tags: t("tags"),
    public: t("published"),
  })[field] ?? field;

const settingText = (setting: string) =>
  ({
    currency: t("Currency"),
    tips: t("Tips"),
    spin: t("Wheel of luck"),
    effects: t("Effects"),
    sub_spins: t("Subscriber spins"),
    sub_effects: t("Subscriber effects"),
    media: t("Videos"),
    sub_media: t("Subscriber videos"),
    message: t("Message"),
    accent: t("Color"),
    font: t("Font"),
  })[setting] ?? setting;

const listed = (names: string[], count: number) =>
  count > names.length
    ? t("{names} and {count} more", { names: names.join(", "), count: count - names.length })
    : names.join(", ");

export function changeLines(changes: BackupChanges): string[] {
  const lines: string[] = [];
  const { added, removed } = changes;
  if (added.count > 0) {
    const names = listed(added.names, added.count);
    lines.push(
      added.count === 1
        ? t("1 place is added: {names}", { names })
        : t("{count} places are added: {names}", { count: added.count, names }),
    );
  }
  if (removed.count > 0) {
    const names = listed(removed.names, removed.count);
    lines.push(
      removed.count === 1
        ? t("1 place is removed: {names}", { names })
        : t("{count} places are removed: {names}", { count: removed.count, names }),
    );
  }
  if (changes.changedCount > 0) {
    const names = listed(
      changes.changed.map((place) => `${place.name} (${place.fields.map(fieldText).join(", ")})`),
      changes.changedCount,
    );
    lines.push(
      changes.changedCount === 1
        ? t("1 place is changed: {names}", { names })
        : t("{count} places are changed: {names}", { count: changes.changedCount, names }),
    );
  }
  if (changes.settings.length > 0) {
    lines.push(
      t("Tip page settings that change: {names}", {
        names: changes.settings.map(settingText).join(", "),
      }),
    );
  }
  return lines;
}
