import { createSignal, For, Show } from "solid-js";
import BrandIcon from "../components/BrandIcon";
import { ask } from "../components/Modal";
import {
  buttonClass,
  cardClass,
  ghostButtonClass,
  inputClass,
  Notice,
  leaveOnEnter,
} from "../components/PageParts";
import {
  deleteAccount,
  type LinkResult,
  paymentProviders,
  saveNames,
  signInPlatforms,
  startLink,
  unlinkAccount,
  type Account,
} from "../data/account";
import { BackendError, isSignedOut } from "../data/backend";
import { pagePath } from "../data/links";
import { channelText, type Platform, platformNames, platforms } from "../data/remoteControl";
import { t } from "../i18n";

const smallButtonClass =
  "inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-ghost-line bg-ghost px-4 font-display text-[15px] font-bold whitespace-nowrap text-ink transition-colors hover:bg-ghost-hover disabled:opacity-60";

const errorText = (error: unknown) =>
  error instanceof BackendError && error.status < 500 && error.message
    ? error.message
    : t("Something went wrong. Try again.");

const linkResultText = (result: LinkResult) =>
  result.linked ? t("Linked.") : (result.error ?? t("Linking did not work. Try again."));

function LinkedAccounts(props: {
  session: string;
  account: Account;
  result: LinkResult | null;
  onAccount: (account: Account) => void;
  onSignOut: () => void;
}) {
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [resultDismissed, setResultDismissed] = createSignal(false);
  const linked = () => platforms.filter((platform) => props.account[platform] !== null);
  const shown = () =>
    platforms.filter(
      (platform) => props.account[platform] !== null || signInPlatforms().includes(platform),
    );
  const lastSignIn = (platform: Platform) =>
    !linked().some((other) => other !== platform && signInPlatforms().includes(other));
  const link = async (platform: Platform) => {
    setBusy(true);
    setError(null);
    try {
      await startLink(platform);
    } catch (error) {
      setError(errorText(error));
      setBusy(false);
    }
  };
  const unlink = async (platform: Platform) => {
    setBusy(true);
    setError(null);
    try {
      props.onAccount(await unlinkAccount(props.session, platform));
    } catch (error) {
      if (isSignedOut(error)) {
        props.onSignOut();
      }
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section class={cardClass}>
      <h2 class="text-xl font-bold">{t("Linked accounts")}</h2>
      <p class="text-ink-2">
        {t(
          "Sign in with any linked account to get this dashboard. Your tip page gets an address for each of them.",
        )}
      </p>
      <Show when={!resultDismissed() && props.result}>
        {(result) => (
          <Notice
            status={result().linked}
            error={!result().linked}
            onClose={() => setResultDismissed(true)}
          >
            {linkResultText(result())}
          </Notice>
        )}
      </Show>
      <Show when={error()}>
        {(error) => (
          <Notice error onClose={() => setError(null)}>
            {error()}
          </Notice>
        )}
      </Show>
      <ul class="flex flex-col gap-3">
        <For each={shown()}>
          {(platform) => (
            <li class="flex items-center gap-3 rounded-2xl border border-line bg-well px-4 py-3">
              <BrandIcon name={platform} class="size-9" />
              <div class="min-w-0 flex-1">
                <div class="font-semibold">{platformNames[platform]}</div>
                <div class="truncate text-[15px] text-muted">
                  <Show when={props.account[platform]} fallback={t("Not linked")}>
                    {(identity) => channelText(platform, identity().login)}
                  </Show>
                </div>
              </div>
              <Show
                when={props.account[platform]}
                fallback={
                  <button
                    type="button"
                    class={smallButtonClass}
                    disabled={busy()}
                    onClick={() => void link(platform)}
                  >
                    {t("Link")}
                  </button>
                }
              >
                <button
                  type="button"
                  class={smallButtonClass}
                  disabled={busy() || lastSignIn(platform)}
                  title={lastSignIn(platform) ? t("Link another account first.") : undefined}
                  onClick={() => void unlink(platform)}
                >
                  {t("Unlink")}
                </button>
              </Show>
            </li>
          )}
        </For>
      </ul>
      <p class="text-[15px] text-muted">
        {t(
          "Free tips for subscribers and assistants need a linked Twitch or Kick account. An account that already has its own page can't be linked. Delete that page first.",
        )}
      </p>
    </section>
  );
}

function Names(props: {
  session: string;
  account: Account;
  onAccount: (account: Account) => void;
  onSignOut: () => void;
}) {
  const shown = () => props.account.displayName ?? "";
  const [handle, setHandle] = createSignal(props.account.handle);
  const [displayName, setDisplayName] = createSignal(shown());
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const typed = () => handle().trim().toLowerCase();
  const url = () => new URL(pagePath(null, props.account.handle), location.origin).href;
  const changed = () => typed() !== props.account.handle || displayName().trim() !== shown();
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const account = await saveNames(props.session, typed(), displayName().trim());
      setHandle(account.handle);
      setDisplayName(account.displayName ?? "");
      props.onAccount(account);
    } catch (error) {
      if (isSignedOut(error)) {
        props.onSignOut();
      }
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      class={cardClass}
      onKeyDown={leaveOnEnter}
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <h2 class="text-xl font-bold">{t("Name")}</h2>
      <Show when={error()}>
        {(error) => (
          <Notice error onClose={() => setError(null)}>
            {error()}
          </Notice>
        )}
      </Show>
      <label class="flex flex-col gap-3">
        <span class="text-lg font-semibold">{t("Handle")}</span>
        <span class="text-ink-2">
          {t("The address of your page, with your tip page and travels map under it.")}
        </span>
        <input
          type="text"
          value={handle()}
          onInput={(event) => setHandle(event.currentTarget.value)}
          required
          minlength={3}
          maxlength={25}
          pattern="[A-Za-z0-9_]+"
          autocapitalize="none"
          autocomplete="off"
          spellcheck={false}
          placeholder={t("Handle")}
          class={inputClass}
        />
      </label>
      <p class="text-[15px] text-muted">
        <a href={url()} target="_blank" rel="noopener" class="underline hover:text-ink">
          {url()}
        </a>
      </p>
      <label class="flex flex-col gap-3">
        <span class="text-lg font-semibold">{t("Display name")}</span>
        <span class="text-ink-2">
          {t("The name shown on your pages. Without one they show your handle.")}
        </span>
        <input
          type="text"
          value={displayName()}
          onInput={(event) => setDisplayName(event.currentTarget.value)}
          maxlength={50}
          autocomplete="off"
          placeholder={props.account.handle}
          class={inputClass}
        />
      </label>
      <button type="submit" class={[buttonClass, "self-start"]} disabled={busy() || !changed()}>
        {t("Save")}
      </button>
    </form>
  );
}

function SignOutEverywhere(props: { onSignOutEverywhere: () => Promise<void> }) {
  const [working, setWorking] = createSignal(false);
  return (
    <div class={cardClass}>
      <h2 class="text-xl font-bold">{t("Sign out everywhere")}</h2>
      <p class="text-ink-2">{t("Signs you out in every browser, including this one.")}</p>
      <div>
        <button
          type="button"
          class={ghostButtonClass}
          disabled={working()}
          onClick={async () => {
            setWorking(true);
            await props.onSignOutEverywhere();
          }}
        >
          {t("Sign out everywhere")}
        </button>
      </div>
    </div>
  );
}

function DeleteAccount(props: { session: string; onSignOut: () => void }) {
  const [working, setWorking] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const remove = async () => {
    if (
      !(await ask(
        t(
          "Your account is deleted with its tip page, Moblin devices, settings and history. This can't be undone.",
        ),
        t("Delete account"),
      ))
    ) {
      return;
    }
    setError(null);
    setWorking(true);
    try {
      await deleteAccount(props.session);
      props.onSignOut();
    } catch (error) {
      if (isSignedOut(error)) {
        props.onSignOut();
        return;
      }
      setError(t("Deleting did not work. Try again."));
    } finally {
      setWorking(false);
    }
  };
  return (
    <div class={cardClass}>
      <h2 class="text-xl font-bold">{t("Delete account")}</h2>
      <p class="text-ink-2">
        {t("Deletes your account with its tip page, Moblin devices, settings and history.")}{" "}
        <Show when={paymentProviders().length > 0}>
          {t("Your payment accounts stay as they are, and tips you got stay with you.")}{" "}
        </Show>
        {t("Signing in again starts over with a new account.")}
      </p>
      <div class="flex flex-wrap items-center gap-4">
        <button
          type="button"
          class={[
            ghostButtonClass,
            "border-danger-line! bg-danger-bg! text-danger! hover:bg-danger-line!",
          ]}
          disabled={working()}
          onClick={remove}
        >
          {t("Delete account")}
        </button>
        <Show when={error()}>
          {(error) => (
            <Notice status onClose={() => setError(null)}>
              {error()}
            </Notice>
          )}
        </Show>
      </div>
    </div>
  );
}

export default function AccountView(props: {
  session: string;
  account: Account;
  linkResult: LinkResult | null;
  onAccount: (account: Account) => void;
  onSignOut: () => void;
  onSignOutEverywhere: () => Promise<void>;
}) {
  const [account, setAccount] = createSignal<Account | null>(null);

  return (
    <div class="flex flex-col gap-8">
      <h1 class="font-display text-3xl font-bold">{t("Account")}</h1>
      <Names
        session={props.session}
        account={account() ?? props.account}
        onAccount={(account) => {
          setAccount(account);
          props.onAccount(account);
        }}
        onSignOut={props.onSignOut}
      />
      <LinkedAccounts
        session={props.session}
        account={account() ?? props.account}
        result={props.linkResult}
        onAccount={(account) => {
          setAccount(account);
          props.onAccount(account);
        }}
        onSignOut={props.onSignOut}
      />
      <SignOutEverywhere onSignOutEverywhere={props.onSignOutEverywhere} />
      <DeleteAccount session={props.session} onSignOut={props.onSignOut} />
    </div>
  );
}
