import { createEffect, createSignal, For, Show } from "solid-js";
import { asset } from "../asset";
import { AiPromptList } from "../components/AiParts";
import AppPermissionsField from "../components/AppPermissionsField";
import Footer from "../components/Footer";
import {
  Band,
  buttonClass,
  cardClass,
  CloudHeader,
  ghostButtonClass,
  Notice,
  PlatformSignIn,
  Spinner,
  TermsLink,
} from "../components/PageParts";
import { createAccountSession, signInPlatforms, signInUrl } from "../data/account";
import {
  type AppPermissions,
  type AppRequest,
  appRequestOf,
  connectApp,
  fetchAppRequest,
  keepAppRequest,
  readOnly,
} from "../data/apps";
import { firstAiPrompts } from "../data/aiApps";
import { backendErrorText, isSignedOut } from "../data/backend";
import { pages } from "../data/links";
import { t, tRich } from "../i18n";

function Consent(props: {
  session: string;
  account: string;
  request: string;
  onSignOut: () => void;
}) {
  const [app, setApp] = createSignal<AppRequest | null>(null);
  const [permissions, setPermissions] = createSignal(readOnly);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  const failed = (error: unknown) => {
    if (isSignedOut(error)) {
      props.onSignOut();
    }
    setError(backendErrorText(error));
  };

  createEffect(
    () => props.request,
    (request) => {
      fetchAppRequest(props.session, request).then(setApp, failed);
    },
  );

  const answer = async (permissions: AppPermissions | null) => {
    setBusy(true);
    setError(null);
    try {
      const { redirect } = await connectApp(props.session, props.request, permissions);
      location.replace(redirect);
    } catch (error) {
      failed(error);
      setBusy(false);
    }
  };

  return (
    <div class={cardClass}>
      <Show when={error()}>{(error) => <Notice error>{error()}</Notice>}</Show>
      <Show when={app()} fallback={error() ? undefined : <Spinner />}>
        {(app) => (
          <>
            <h1 class="text-2xl font-bold text-balance">
              {t("Let {name} use your Moblin Cloud?", { name: app().name })}
            </h1>
            <div class="flex flex-col gap-1 rounded-2xl border border-amber-line bg-amber-bg px-4 py-3 text-amber-ink">
              <span class="text-[15px]">{t("You will be sent to")}</span>
              <span class="font-mono text-xl font-bold break-all">
                {app().local ? t("an app on this computer") : app().address}
              </span>
              <span class="text-[15px]">
                {t(
                  "Any app can call itself anything. Only go on if you just started this in an app you trust.",
                )}
              </span>
            </div>
            <p class="text-ink-2">{t("Signed in as {name}.", { name: props.account })}</p>
            <AppPermissionsField permissions={permissions()} onChange={setPermissions} />
            <div class="flex flex-col gap-3">
              <span class="text-lg font-semibold">{t("Then try asking")}</span>
              <AiPromptList prompts={firstAiPrompts.slice(0, 2)} />
            </div>
            <p class="text-[15px] text-muted">
              {t(
                "On pages you assist it can never do more than you may, and only if the streamer lets you use AI apps there. What an AI reads is sent to whoever runs it. Your Moblin Cloud key and payment accounts are never shared with it, and stream keys and other secrets only if you allow it.",
              )}
            </p>
            <div class="flex flex-wrap gap-3">
              <button
                type="button"
                class={buttonClass}
                disabled={busy()}
                onClick={() => void answer(permissions())}
              >
                {t("Allow")}
              </button>
              <button
                type="button"
                class={ghostButtonClass}
                disabled={busy()}
                onClick={() => void answer(null)}
              >
                {t("Cancel")}
              </button>
            </div>
          </>
        )}
      </Show>
    </div>
  );
}

export default function Connect() {
  const request = window.top === window.self ? appRequestOf(location.hash) : null;
  const { session, loading, signOut } = createAccountSession();

  return (
    <>
      <CloudHeader />
      <main>
        <Band>
          <Show
            when={request}
            fallback={
              <div class={cardClass}>
                <h1 class="text-2xl font-bold">{t("Connect an AI app")}</h1>
                <p class="text-ink-2">
                  {t("Start connecting in the app you want to use with Moblin Cloud.")}
                </p>
                <div>
                  <a href={asset(pages.ai)} class={buttonClass}>
                    {t("See how to connect")}
                  </a>
                </div>
              </div>
            }
          >
            {(request) => (
              <Show when={!loading()} fallback={<Spinner />}>
                <Show
                  when={session()}
                  keyed
                  fallback={
                    <div class={cardClass}>
                      <h1 class="text-2xl font-bold">{t("Sign in to connect the app")}</h1>
                      <div class="flex flex-wrap gap-3">
                        <For each={signInPlatforms()}>
                          {(platform) => (
                            <span onClick={() => keepAppRequest(request())}>
                              <PlatformSignIn
                                platform={platform}
                                href={signInUrl(platform)}
                                large
                              />
                            </span>
                          )}
                        </For>
                      </div>
                    </div>
                  }
                >
                  {(current) => (
                    <Consent
                      session={current.session}
                      account={current.account.name}
                      request={request()}
                      onSignOut={signOut}
                    />
                  )}
                </Show>
              </Show>
            )}
          </Show>
        </Band>
      </main>
      <Footer
        note={tRich("Using Moblin Cloud and your tip page means you agree to the {terms}.", {
          terms: <TermsLink leaf />,
        })}
      />
    </>
  );
}
