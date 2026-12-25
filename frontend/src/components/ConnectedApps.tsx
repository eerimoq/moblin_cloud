import { createSignal, For, onSettled, Show } from "solid-js";
import {
  type AppPermissions,
  type Apps,
  changeAppPermissions,
  createAppToken,
  fetchApps,
  readOnly,
  removeApp,
} from "../data/apps";
import { backendErrorText, isSignedOut } from "../data/backend";
import { t } from "../i18n";
import AppPermissionsField, { permissionsText } from "./AppPermissionsField";
import { timeAgo } from "./Latest";
import { ask } from "./Modal";
import { cardClass, inputClass, leaveOnEnter, Notice, smallButtonClass, Value } from "./PageParts";

export default function ConnectedApps(props: { session: string; onSignOut: () => void }) {
  const [apps, setApps] = createSignal<Apps | null>(null);
  const [token, setToken] = createSignal<string | null>(null);
  const [name, setName] = createSignal("");
  const [permissions, setPermissions] = createSignal(readOnly);
  const [editing, setEditing] = createSignal<{ id: string; permissions: AppPermissions } | null>(
    null,
  );
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  const run = async (change: () => Promise<Apps>) => {
    setBusy(true);
    setError(null);
    try {
      const answer = await change();
      setApps(answer);
      return answer;
    } catch (error) {
      if (isSignedOut(error)) {
        props.onSignOut();
      }
      setError(backendErrorText(error));
      return null;
    } finally {
      setBusy(false);
    }
  };

  onSettled(() => {
    void run(() => fetchApps(props.session));
  });

  const create = async () => {
    const answer = await run(() => createAppToken(props.session, name().trim(), permissions()));
    if (answer?.token) {
      setToken(answer.token);
      setName("");
      setPermissions(readOnly);
    }
  };

  const savePermissions = async (edited: { id: string; permissions: AppPermissions }) => {
    if (await run(() => changeAppPermissions(props.session, edited.id, edited.permissions))) {
      setEditing(null);
    }
  };

  const remove = async (id: string, name: string) => {
    if (await ask(t("{name} can't use your Moblin Cloud any more.", { name }), t("Disconnect"))) {
      await run(() => removeApp(props.session, id));
    }
  };

  return (
    <section class={cardClass}>
      <h2 class="text-xl font-bold">{t("AI apps")}</h2>
      <p class="text-ink-2">
        {t(
          "Let an AI use your Moblin Cloud. Add this address as an MCP server or connector in Claude, Mistral or an app running a model on your own computer.",
        )}
      </p>
      <Show when={apps()}>
        {(apps) => <Value label={t("MCP server address")} text={apps().url} />}
      </Show>
      <p class="text-[15px] text-muted">
        {t(
          "What an AI reads is sent to whoever runs it. Your key, payment accounts and stream keys are never shared with it.",
        )}
      </p>
      <Show when={error()}>
        {(error) => (
          <Notice error onClose={() => setError(null)}>
            {error()}
          </Notice>
        )}
      </Show>
      <Show when={apps()?.apps.length}>
        <ul class="flex flex-col gap-3">
          <For each={apps()?.apps}>
            {(app) => (
              <li class="flex flex-col gap-4 rounded-2xl border border-line bg-well px-4 py-3">
                <div class="flex flex-wrap items-center gap-3">
                  <div class="min-w-40 flex-1">
                    <div class="truncate font-semibold">{app.name}</div>
                    <div class="text-[15px] break-words text-ink-2">
                      {app.address ?? t("App token")} · {permissionsText(app.permissions)}
                    </div>
                    <div class="text-[15px] text-muted">
                      {app.lastUsed === null
                        ? t("Never used")
                        : t("Last used {time}", { time: timeAgo(app.lastUsed) })}
                    </div>
                  </div>
                  <button
                    type="button"
                    class={smallButtonClass}
                    disabled={busy()}
                    aria-expanded={editing()?.id === app.id ? "true" : "false"}
                    onClick={() =>
                      setEditing(
                        editing()?.id === app.id
                          ? null
                          : { id: app.id, permissions: app.permissions },
                      )
                    }
                  >
                    {editing()?.id === app.id ? t("Cancel") : t("Edit")}
                  </button>
                  <button
                    type="button"
                    class={smallButtonClass}
                    disabled={busy()}
                    onClick={() => void remove(app.id, app.name)}
                  >
                    {t("Disconnect")}
                  </button>
                </div>
                <Show when={editing()?.id === app.id ? editing() : null}>
                  {(edited) => (
                    <>
                      <AppPermissionsField
                        permissions={edited().permissions}
                        onChange={(permissions) => setEditing({ id: app.id, permissions })}
                      />
                      <p class="text-[15px] text-muted">
                        {t("If the app does not notice the change, restart it.")}
                      </p>
                      <button
                        type="button"
                        class={[smallButtonClass, "self-start"]}
                        disabled={busy()}
                        onClick={() => void savePermissions(edited())}
                      >
                        {t("Save")}
                      </button>
                    </>
                  )}
                </Show>
              </li>
            )}
          </For>
        </ul>
      </Show>
      <Show when={token()}>
        {(token) => (
          <>
            <Notice status onClose={() => setToken(null)}>
              {t("Copy the token now. It is not shown again.")}
            </Notice>
            <Value label={t("App token")} text={token()} secret />
          </>
        )}
      </Show>
      <details>
        <summary class="cursor-pointer font-semibold">{t("Create an app token")}</summary>
        <form
          class="mt-4 flex flex-col gap-5"
          onKeyDown={leaveOnEnter}
          onSubmit={(event) => {
            event.preventDefault();
            void create();
          }}
        >
          <p class="text-ink-2">
            {t(
              "Only for apps that can't sign in, which send it as a Bearer token in the Authorization header. Anyone who has it can use it.",
            )}
          </p>
          <label class="flex flex-col gap-3">
            <span class="text-lg font-semibold">{t("Name")}</span>
            <input
              type="text"
              value={name()}
              onInput={(event) => setName(event.currentTarget.value)}
              required
              maxlength={50}
              autocomplete="off"
              placeholder="LM Studio"
              class={inputClass}
            />
          </label>
          <AppPermissionsField permissions={permissions()} onChange={setPermissions} />
          <button
            type="submit"
            class={[smallButtonClass, "self-start"]}
            disabled={busy() || name().trim() === ""}
          >
            {t("Create")}
          </button>
        </form>
      </details>
    </section>
  );
}
