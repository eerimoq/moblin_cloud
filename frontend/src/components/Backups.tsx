import { createSignal, For, onSettled, Show } from "solid-js";
import { backendErrorText, isSignedOut } from "../data/backend";
import {
  type Backups as Kept,
  type BackupChanges,
  backupChanges,
  backupTime,
  causeText,
  changeLines,
  fetchBackups,
  restoreBackup,
} from "../data/backups";
import { t } from "../i18n";
import { cardClass, dangerButtonClass, Notice, smallButtonClass } from "./PageParts";

type Restoring = {
  name: string;
  changes: BackupChanges;
  restore: () => Promise<void>;
};

export default function Backups(props: {
  session: string;
  premium: boolean;
  onSignOut: () => void;
}) {
  const [kept, setBackups] = createSignal<Kept | null>(null);
  const backups = () => kept()?.backups ?? null;
  const [restoring, setRestoring] = createSignal<Restoring | null>(null);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [restored, setRestored] = createSignal(false);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setRestored(false);
    try {
      await action();
      return true;
    } catch (error) {
      if (isSignedOut(error)) {
        props.onSignOut();
      }
      setError(backendErrorText(error));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const refresh = async () => {
    setBackups(await fetchBackups(props.session));
  };

  onSettled(() => {
    void run(refresh);
  });

  const preview = (
    name: string,
    changes: () => Promise<BackupChanges>,
    restore: () => Promise<void>,
  ) =>
    run(async () => {
      setRestoring(null);
      setRestoring({ name, changes: await changes(), restore });
    });

  const restore = async (picked: Restoring) => {
    const done = await run(async () => {
      await picked.restore();
      setRestoring(null);
      await refresh();
    });
    setRestored(done);
  };

  return (
    <section class={cardClass}>
      <h2 class="text-xl font-bold">{t("Backups")}</h2>
      <p class="text-ink-2">
        {t(
          "A backup holds your places and tip page settings. One is saved before they change, at most once a day.",
        )}
        <Show when={kept()}>
          {(kept) => (
            <>
              {" "}
              {t("The {count} latest are kept for 30 days.", { count: kept().kept })}
              <Show when={!props.premium}> {t("Premium accounts keep 10.")}</Show>
            </>
          )}
        </Show>
      </p>
      <p class="text-[15px] text-muted">
        {t("Your banner, payment accounts and what is set up in Moblin are not in a backup.")}
      </p>
      <Show when={error()}>
        {(error) => (
          <Notice error onClose={() => setError(null)}>
            {error()}
          </Notice>
        )}
      </Show>
      <Show when={restored()}>
        <Notice status onClose={() => setRestored(false)}>
          {t("The backup is restored.")}
        </Notice>
      </Show>
      <Show when={restoring()}>
        {(picked) => (
          <div class="flex flex-col gap-3 rounded-2xl border border-line bg-well px-4 py-3">
            <h3 class="font-semibold">
              {t("Restoring the backup {name}", { name: picked().name })}
            </h3>
            <Show
              when={changeLines(picked().changes).length > 0}
              fallback={
                <p class="text-ink-2">
                  {t("Nothing changes. Your places and settings are already like this backup.")}
                </p>
              }
            >
              <ul class="flex list-disc flex-col gap-1 pl-5 text-ink-2">
                <For each={changeLines(picked().changes)}>
                  {(line) => <li class="break-words">{line}</li>}
                </For>
              </ul>
              <p class="text-[15px] text-muted">
                {t("Restoring can't be undone. What changed since your latest backup is lost.")}
              </p>
            </Show>
            <div class="flex flex-wrap gap-3">
              <button
                type="button"
                class={dangerButtonClass}
                disabled={busy() || changeLines(picked().changes).length === 0}
                onClick={() => void restore(picked())}
              >
                {t("Restore")}
              </button>
              <button
                type="button"
                class={smallButtonClass}
                disabled={busy()}
                onClick={() => setRestoring(null)}
              >
                {t("Cancel")}
              </button>
            </div>
          </div>
        )}
      </Show>
      <Show when={backups()?.length} fallback={<p class="text-muted">{t("No backups yet.")}</p>}>
        <ul class="flex flex-col divide-y divide-line">
          <For each={backups() ?? []} keyed={(backup) => backup.id}>
            {(backup) => (
              <li class="flex items-center gap-2 py-2">
                <span class="flex min-w-0 flex-1 flex-col">
                  <span class="font-semibold">{backupTime(backup().at)}</span>
                  <span class="text-[15px] text-muted">
                    {causeText(backup().cause)} ·{" "}
                    {backup().places === 1
                      ? t("1 place")
                      : t("{count} places", { count: backup().places })}
                  </span>
                </span>
                <button
                  type="button"
                  class={[smallButtonClass, "shrink-0"]}
                  disabled={busy()}
                  onClick={() =>
                    void preview(
                      backupTime(backup().at),
                      () => backupChanges(props.session, backup().id),
                      () => restoreBackup(props.session, backup().id),
                    )
                  }
                >
                  {t("Restore")}
                </button>
              </li>
            )}
          </For>
        </ul>
      </Show>
    </section>
  );
}
