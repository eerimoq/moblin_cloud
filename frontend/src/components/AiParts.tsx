import { createSignal, For, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { aiHintKey, aiNeedLabels, type AiPrompt } from "../data/aiApps";
import { t } from "../i18n";
import { readStored, store } from "../storage";
import CopyButton from "./CopyButton";
import Icon from "./Icon";
import { Value } from "./PageParts";

function Asked(props: { children: JSX.Element }) {
  return (
    <p class="max-w-[85%] self-end rounded-2xl rounded-br-md bg-moss px-4 py-2.5 text-[15px] font-semibold text-white">
      {props.children}
    </p>
  );
}

function Did(props: { children: JSX.Element }) {
  return (
    <p class="flex items-center gap-2 self-start rounded-full border border-line bg-well px-3 py-1.5 text-[13px] font-semibold text-ink-2">
      <Icon name="check" class="size-3.5 shrink-0 text-leaf" />
      {props.children}
    </p>
  );
}

function Answered(props: { children: JSX.Element }) {
  return (
    <p class="max-w-[85%] self-start rounded-2xl rounded-bl-md border border-line bg-card px-4 py-2.5 text-[15px] text-ink">
      {props.children}
    </p>
  );
}

export function AiChat() {
  return (
    <div
      inert
      aria-hidden="true"
      class="mx-auto flex w-full max-w-[420px] flex-col gap-3 rounded-3xl border border-line bg-page p-4 shadow-2xl select-none sm:p-5"
    >
      <div class="flex items-center gap-2.5 border-b border-line pb-3">
        <span class="flex size-8 items-center justify-center rounded-full bg-moss text-white">
          <Icon name="sparkles" class="size-4" />
        </span>
        <span class="font-display text-[15px] font-bold">{t("Your AI app")}</span>
        <span class="ml-auto flex items-center gap-1.5 text-[13px] text-muted">
          <span class="size-2 rounded-full bg-leaf" />
          Moblin Cloud
        </span>
      </div>
      <Asked>{t("How is my stream doing?")}</Asked>
      <Did>{t("Read the status")}</Did>
      <Answered>{t("You are live at 6.2 Mbps with 128 viewers. The battery is at 64%.")}</Answered>
      <Asked>{t("Switch to my BRB scene and mute me.")}</Asked>
      <Did>{t("Switched scene to BRB")}</Did>
      <Did>{t("Muted")}</Did>
      <Answered>{t("Done. BRB is showing and you are muted.")}</Answered>
    </div>
  );
}

export function AiPromptList(props: { prompts: AiPrompt[]; needs?: boolean }) {
  return (
    <ul class="flex flex-col gap-2">
      <For each={props.prompts}>
        {(prompt) => (
          <li class="flex items-center gap-2 rounded-2xl border border-line bg-well py-2 pr-2 pl-4">
            <span class="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
              <span class="text-[15px] text-pretty">“{prompt.text}”</span>
              <Show when={props.needs}>
                <span class="shrink-0 rounded-md border border-line px-1.5 py-0.5 text-[11px] leading-none font-bold tracking-[0.06em] text-muted uppercase">
                  {aiNeedLabels[prompt.needs]}
                </span>
              </Show>
            </span>
            <CopyButton text={prompt.text} />
          </li>
        )}
      </For>
    </ul>
  );
}

export function ConnectSteps(props: { url: string }) {
  const steps = () => [
    t(
      "In Claude, Mistral or another app with MCP, open the connectors in its settings and add a custom one with this address.",
    ),
    t("Sign in to Moblin Cloud when the app sends you here, and pick what it may do."),
    t("Ask it something about your stream."),
  ];
  return (
    <div class="flex flex-col gap-5">
      <Value label={t("MCP server address")} text={props.url} />
      <ol class="flex flex-col gap-3">
        <For each={steps()}>
          {(step, index) => (
            <li class="flex items-start gap-3">
              <span class="flex size-7 shrink-0 items-center justify-center rounded-full bg-moss font-display text-[14px] font-bold text-white">
                {index() + 1}
              </span>
              <span class="pt-0.5 text-ink-2 text-pretty">{step}</span>
            </li>
          )}
        </For>
      </ol>
    </div>
  );
}

export function AiHint(props: { id: string; text: string; href?: string; onOpen?: () => void }) {
  const [hidden, setHidden] = createSignal(readStored(aiHintKey(props.id)) !== null);
  const linkClass = "font-bold whitespace-nowrap text-leaf hover:text-leaf-bright";
  return (
    <Show when={!hidden()}>
      <p class="flex items-center gap-3 rounded-2xl border border-line bg-card px-4 py-3 text-[15px]">
        <Icon name="sparkles" class="size-5 shrink-0 text-leaf" />
        <span class="min-w-0 flex-1 text-ink-2 text-pretty">
          {props.text}{" "}
          <Show
            when={props.onOpen}
            fallback={
              <a href={props.href} class={linkClass}>
                {t("AI apps")}
              </a>
            }
          >
            {(onOpen) => (
              <button type="button" class={linkClass} onClick={() => onOpen()()}>
                {t("AI apps")}
              </button>
            )}
          </Show>
        </span>
        <button
          type="button"
          class="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-ghost hover:text-ink"
          aria-label={t("Hide this tip")}
          title={t("Hide")}
          onClick={() => {
            store(aiHintKey(props.id), "hidden");
            setHidden(true);
          }}
        >
          <Icon name="close" class="size-4" />
        </button>
      </p>
    </Show>
  );
}
