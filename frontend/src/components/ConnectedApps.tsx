import { createSignal, For, onSettled, Show } from "solid-js";
import { asset } from "../asset";
import { firstAiPrompts } from "../data/aiApps";
import {
  type AppPermissions,
  type Apps,
  changeAppPermissions,
  createAppToken,
  fetchApps,
  readOnly,
  removeApp,
  withRemoteControl,
} from "../data/apps";
import { backendErrorText, isSignedOut } from "../data/backend";
import { pages } from "../data/links";
import { t, tRich } from "../i18n";
import { AiPromptList, ConnectSteps } from "./AiParts";
import AppPermissionsField, { accessText } from "./AppPermissionsField";
import Icon from "./Icon";
import { timeAgo } from "./Latest";
import { ask } from "./Modal";
import { AccessPicker, PermissionBox, PermissionRow } from "./PermissionParts";
import {
  cardClass,
  inputClass,
  leaveOnEnter,
  Notice,
  smallButtonClass,
  Value,
  ErrorNotice,
} from "./PageParts";

export default function ConnectedApps(props: {
  session: string;
  onSignOut: () => void;
  onCount?: (count: number) => void;
}) {
  const [apps, setApps] = createSignal<Apps | null>(null);
  const [token, setToken] = createSignal<string | null>(null);
  const [name, setName] = createSignal("");
  const [permissions, setPermissions] = createSignal(readOnly);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  let queue = Promise.resolve();
  const queued = <T,>(action: () => Promise<T>) => {
    const result = queue.then(action);
    queue = result.then(
      () => {},
      () => {},
    );
    return result;
  };

  const run = async (change: () => Promise<Apps>) => {
    setBusy(true);
    setError(null);
    try {
      const answer = await queued(change);
      setApps(answer);
      props.onCount?.(answer.apps.length);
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

  const change = (id: string, edit: (permissions: AppPermissions) => AppPermissions) =>
    queued(async () => {
      const app = apps()?.apps.find((app) => app.id === id);
      if (!app) {
        return false;
      }
      setError(null);
      try {
        setApps(await changeAppPermissions(props.session, id, edit(app.permissions)));
        return true;
      } catch (error) {
        if (isSignedOut(error)) {
          props.onSignOut();
        }
        setError(backendErrorText(error));
        return false;
      }
    });

  const remove = async (id: string, name: string) => {
    if (await ask(t("{name} can't use your Moblin Cloud any more.", { name }), t("Disconnect"))) {
      await run(() => removeApp(props.session, id));
    }
  };

  return (
    <section class={cardClass}>
      <h2 class="text-xl font-bold">{t("AI apps")}</h2>
      <p class="text-ink-2">
        {tRich(
          "Connect Claude, Mistral or another AI app and ask it about your stream, to switch scene or to build one. See {link}.",
          {
            link: (
              <a href={asset(pages.ai)} class="font-semibold text-leaf hover:text-leaf-bright">
                {t("what you can ask")}
              </a>
            ),
          },
        )}
      </p>
      <ErrorNotice text={error()} onClose={() => setError(null)} />
      <Show when={apps()}>
        {(apps) => (
          <Show when={apps().apps.length === 0}>
            <ConnectSteps url={apps().url} />
            <div class="flex flex-col gap-3">
              <span class="text-lg font-semibold">{t("Then try asking")}</span>
              <AiPromptList prompts={firstAiPrompts} />
            </div>
          </Show>
        )}
      </Show>
      <p class="text-[15px] text-muted">
        {t(
          "What an AI reads is sent to whoever runs it. Your Moblin Cloud key and payment accounts are never shared with it, and stream keys and other secrets only if you allow it.",
        )}
      </p>
      <Show when={apps()?.apps.length}>
        <ul class="rounded-2xl border border-line">
          <For keyed={false} each={apps()?.apps}>
            {(app) => (
              <li class="flex items-start gap-3 border-line px-4 py-3 not-first:border-t first:rounded-t-[14px] last:rounded-b-[14px] odd:bg-well even:bg-card">
                <div class="flex min-w-0 flex-1 flex-col gap-3">
                  <div class="min-w-0">
                    <div class="truncate font-semibold">{app().name}</div>
                    <div class="text-[14px] break-words text-ink-2">
                      {app().address ?? t("App token")}
                    </div>
                    <div class="truncate text-[14px] text-muted">
                      {app().lastUsed === null
                        ? t("Never used")
                        : t("Last used {time}", { time: timeAgo(app().lastUsed ?? 0) })}
                    </div>
                  </div>
                  <PermissionRow title={t("Dashboard")}>
                    <PermissionBox
                      checked
                      disabled
                      text={t("Read")}
                      label={t("Read")}
                      help={t("See your pages, tips, page settings and published places.")}
                      onChange={() => Promise.resolve(false)}
                    />
                    <PermissionBox
                      checked={app().permissions.editSettings}
                      text={t("Edit settings")}
                      label={t("Let {name} edit your settings", { name: app().name })}
                      help={t("Change page settings and places, and see unpublished places.")}
                      onChange={(editSettings) =>
                        change(app().id, (permissions) => ({ ...permissions, editSettings }))
                      }
                    />
                  </PermissionRow>
                  <PermissionRow title={t("Remote control")}>
                    <AccessPicker
                      access={app().permissions.remoteControl}
                      label={t("What {name} may do with the remote control", {
                        name: app().name,
                      })}
                      help={`${accessText("view")} ${accessText("control")}`}
                      onChange={(access) =>
                        change(app().id, (permissions) => withRemoteControl(permissions, access))
                      }
                    />
                    <div class="flex basis-full flex-wrap items-center gap-x-5 gap-y-2">
                      <PermissionBox
                        checked={app().permissions.preview}
                        disabled={app().permissions.remoteControl === "none"}
                        text={t("Preview")}
                        label={t("Let {name} see the stream preview", { name: app().name })}
                        help={t(
                          "See the stream preview, one picture at a time. It can show where you are.",
                        )}
                        onChange={(preview) =>
                          change(app().id, (permissions) => ({ ...permissions, preview }))
                        }
                      />
                      <PermissionBox
                        checked={app().permissions.goLive}
                        disabled={app().permissions.remoteControl !== "control"}
                        text={t("Go live")}
                        label={t("Let {name} go live", { name: app().name })}
                        help={t("Start the stream. Ending it is always allowed.")}
                        onChange={(goLive) =>
                          change(app().id, (permissions) => ({ ...permissions, goLive }))
                        }
                      />
                      <PermissionBox
                        checked={app().permissions.secrets}
                        disabled={app().permissions.remoteControl === "none"}
                        text={t("Secrets")}
                        label={t("Let {name} see and change secrets", { name: app().name })}
                        help={t(
                          "See and change stream URLs, keys, passwords, webhooks and API keys in Moblin's settings.",
                        )}
                        onChange={(secrets) =>
                          change(app().id, (permissions) => ({ ...permissions, secrets }))
                        }
                      />
                      <PermissionBox
                        checked={app().permissions.moderate}
                        disabled={app().permissions.remoteControl !== "control"}
                        text={t("Moderate viewers")}
                        label={t("Let {name} moderate viewers", { name: app().name })}
                        help={t(
                          "Ban, time out and unban viewers on your Twitch and Kick channels, and make them moderators and VIPs.",
                        )}
                        onChange={(moderate) =>
                          change(app().id, (permissions) => ({ ...permissions, moderate }))
                        }
                      />
                    </div>
                  </PermissionRow>
                </div>
                <button
                  type="button"
                  class="flex size-10 shrink-0 items-center justify-center rounded-xl text-danger transition-colors hover:bg-danger-bg disabled:opacity-50"
                  disabled={busy()}
                  aria-label={t("Remove {name}", { name: app().name })}
                  title={t("Disconnect")}
                  onClick={() => void remove(app().id, app().name)}
                >
                  <Icon name="trash" class="size-5" />
                </button>
              </li>
            )}
          </For>
        </ul>
        <p class="text-[15px] text-muted">
          {t("If the app does not notice the change, restart it.")}
        </p>
        <details>
          <summary class="cursor-pointer font-semibold">{t("Connect another app")}</summary>
          <div class="mt-4">
            <ConnectSteps url={apps()?.url ?? ""} />
          </div>
        </details>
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
