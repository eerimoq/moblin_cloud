import { createMemo, createSignal, Show } from "solid-js";
import { asset } from "../asset";
import { AiHint } from "../components/AiParts";
import Graphs from "../components/Graphs";
import MoblinScreen, { NotConnected } from "../components/MoblinScreen";
import MomMessage from "../components/MomMessage";
import SectionMenu, {
  connectedOrNot,
  createSectionChoice,
  type Section,
} from "../components/SectionMenu";
import Icon from "../components/Icon";
import { cardClass } from "../components/PageParts";
import { useDeviceFeed, usePreviewFeed, type DeviceFeed } from "../components/deviceFeed";
import { pages } from "../data/links";
import { formatBits } from "../data/moblin";
import { t } from "../i18n";
import { readStored, store } from "../storage";

const previewHiddenKey = "previewHidden";
const phoneWindowKey = "phoneWindow";

export default function DeviceView(props: {
  session: string;
  page: string;
  device: string;
  preview: boolean | null;
  goLive: boolean;
  secrets: boolean;
  remoteControl: boolean;
  nameOf: (device: string) => string | undefined;
  onSignOut: () => void;
}) {
  const current = createMemo(() => ({
    device: props.device,
    feed: useDeviceFeed(props.session, props.page, props.device, props.onSignOut),
  }));
  const shown = createMemo<{ device: string; feed: DeviceFeed } | undefined>((previous) =>
    current().feed.loaded() || !previous ? current() : previous,
  );
  const feed = () => shown()!.feed;
  const loaded = () => feed().loaded();
  const connected = () => feed().connected();
  const streaming = () => feed().streaming();
  const history = () => feed().history();

  const online = () => connected() && streaming();
  const sections: Section[] = [
    {
      id: "phone",
      label: t("Device"),
      icon: "screen",
      status: () => connectedOrNot(online()),
    },
    {
      id: "graphs",
      label: t("Graphs"),
      icon: "chart",
      status: () => {
        const bitrate = history().at(-1)?.bitrate;
        return bitrate === null || bitrate === undefined
          ? null
          : { on: online(), text: formatBits(bitrate) };
      },
    },
  ];
  const { active, select } = createSectionChoice(() => sections);

  const [previewHidden, setPreviewHidden] = createSignal(readStored(previewHiddenKey) === "1");
  const togglePreview = () => {
    const hidden = !previewHidden();
    setPreviewHidden(hidden);
    store(previewHiddenKey, hidden ? "1" : null);
  };
  const [windowed, setWindowed] = createSignal(readStored(phoneWindowKey) === "1");
  const toggleWindow = () => {
    const shown = !windowed();
    setWindowed(shown);
    store(phoneWindowKey, shown ? "1" : null);
  };
  const previewDevice = createMemo(() =>
    active() === "phone" && props.preview === true && !previewHidden() ? props.device : null,
  );
  const previewFeed = createMemo(() => {
    const device = previewDevice();
    return device === null ? null : usePreviewFeed(props.session, props.page, device);
  });
  const preview = () => (connected() ? (previewFeed()?.() ?? null) : null);

  return (
    <>
      <Show when={loaded()}>
        <div class="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)] lg:items-start">
          <SectionMenu
            label={t("Device page")}
            sections={sections}
            active={active()}
            onSelect={select}
          />
          <div class="min-w-0">
            <div hidden={active() !== "phone"} class="flex flex-col gap-6">
              <Show when={props.remoteControl}>
                <AiHint
                  id="device"
                  text={t(
                    "An AI app can build scenes, widgets and macros for you, and look at the result when it may see the preview.",
                  )}
                  href={asset(pages.ai)}
                />
              </Show>
              <div class={cardClass}>
                <div class="flex items-center justify-between gap-3">
                  <h2 class="text-xl font-bold">{t("Device")}</h2>
                  <div class="flex flex-wrap justify-end gap-2">
                    <button
                      type="button"
                      aria-pressed={windowed() ? "true" : "false"}
                      onClick={toggleWindow}
                      class="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line px-3 text-[13px] font-semibold text-ink-2 transition-colors hover:bg-ghost hover:text-ink"
                    >
                      <Icon name={windowed() ? "smartphone" : "screen"} class="size-4" />
                      {windowed() ? t("Show as a phone") : t("Show as a window")}
                    </button>
                    <Show when={props.preview === true}>
                      <button
                        type="button"
                        aria-pressed={previewHidden() ? "true" : "false"}
                        title={t("Hiding the stream preview saves bandwidth on the phone.")}
                        onClick={togglePreview}
                        class="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line px-3 text-[13px] font-semibold text-ink-2 transition-colors hover:bg-ghost hover:text-ink"
                      >
                        <Icon name={previewHidden() ? "eye" : "eye-off"} class="size-4" />
                        {previewHidden() ? t("Show stream preview") : t("Hide stream preview")}
                      </button>
                    </Show>
                  </div>
                </div>
                <p class="text-[15px] text-ink-2">
                  {t(
                    "What the Moblin app shows on the device, with the same buttons to control it.",
                  )}
                </p>
                <Show when={props.preview === false}>
                  <p class="text-[15px] text-muted">
                    {t("The streamer has not let you see the stream preview.")}
                  </p>
                </Show>
                <Show when={!props.remoteControl}>
                  <p class="text-[15px] text-muted">
                    {t("The streamer has not let you control Moblin.")}
                  </p>
                </Show>
                <div
                  class={[
                    "relative",
                    windowed() ? "flex h-[max(420px,calc(100dvh-20rem))] flex-col" : "",
                  ]}
                >
                  <MoblinScreen
                    fit={windowed()}
                    window={windowed()}
                    page={props.page}
                    state={feed().state()}
                    status={feed().status()}
                    settings={feed().settings()}
                    preview={preview()}
                    goLive={props.goLive}
                    secrets={props.secrets}
                    remoteControl={props.remoteControl}
                    connected={online()}
                    pending={feed().pending()}
                    onControl={(control) => feed().control(control)}
                    onRequest={feed().request}
                    onEffect={(effect) => feed().effect(effect)}
                  />
                  <NotConnected
                    feed={feed()}
                    name={props.nameOf(shown()!.device) ?? feed().name()}
                  />
                </div>
                <MomMessage
                  session={props.session}
                  page={props.page}
                  device={props.device}
                  enabled={online()}
                  onSignOut={props.onSignOut}
                />
              </div>
            </div>
            <div hidden={active() !== "graphs"}>
              <Graphs history={history()} />
            </div>
          </div>
        </div>
      </Show>
    </>
  );
}
