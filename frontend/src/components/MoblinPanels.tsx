import {
  createMemo,
  createSignal,
  Errored,
  For,
  lazy,
  Loading as LoadingBoundary,
  Match,
  Show,
  Switch,
} from "solid-js";
import {
  Choices,
  Empty,
  Group,
  Loading,
  NavRow,
  PanelView,
  PhoneSwitch,
  type Remote,
  rowClass,
} from "./MoblinParts";
import { FeatureVideosGrid, FeatureVideosSection } from "./sceneEditor/Form";
import type { Editor } from "./sceneEditor/store";
import type { Control, MoblinReaction, Named } from "../data/account";
import { allFeatureVideos, featureVideos } from "../data/featureVideos";
import { links } from "../data/links";
import { formatBits } from "../data/moblin";
import { effectImage, effectName, soundBoardGroups } from "../data/effects";
import { appleReactions, macroReactions, reactionImage } from "../data/moblinMacros";
import { t } from "../i18n";
import Icon from "./Icon";
import SceneWidgetsPanel from "./sceneEditor/SceneWidgetsPanel";

const StreamsSettings = lazy(() => import("./streamSettings/StreamsSettings"));
const ChatSettings = lazy(() => import("./chatSettings/ChatSettings"));
const AudioSettings = lazy(() => import("./audioSettings/AudioSettings"));
const DisplaySettings = lazy(() => import("./displaySettings/DisplaySettings"));
const CameraSettings = lazy(() => import("./cameraSettings/CameraSettings"));
const LocationSettings = lazy(() => import("./locationSettings/LocationSettings"));
const IngestsSettings = lazy(() => import("./ingestsSettings/IngestsSettings"));
const MacrosSettings = lazy(() => import("./macrosSettings/MacrosSettings"));

export type Panel =
  | "mic"
  | "bitrate"
  | "priorities"
  | "autoSceneSwitcher"
  | "macros"
  | "sceneWidgets"
  | "widgetControls"
  | "reactions"
  | "soundBoard"
  | "settings";

function Mics(props: { remote: Remote; footer?: string }) {
  return (
    <Show when={props.remote.settings} fallback={<Loading />}>
      {(settings) => (
        <Choices
          items={settings().mics}
          selected={props.remote.state.mic}
          icon="mic"
          disabled={props.remote.disabled("setMic")}
          footer={props.footer}
          onPick={(id) => void props.remote.control({ setMic: { id } })}
        />
      )}
    </Show>
  );
}

function Bitrates(props: { remote: Remote }) {
  return (
    <Show when={props.remote.settings} fallback={<Loading />}>
      {(settings) => (
        <Choices
          items={settings().bitratePresets.map((preset) => ({
            id: preset.id,
            name: formatBits(preset.bitrate),
          }))}
          selected={props.remote.state.bitrate}
          disabled={props.remote.disabled("setBitratePreset")}
          onPick={(id) => void props.remote.control({ setBitratePreset: { id } })}
        />
      )}
    </Show>
  );
}

function Priorities(props: { remote: Remote }) {
  return (
    <Show when={props.remote.settings} fallback={<Loading />}>
      {(settings) => (
        <>
          <Group footer={t("Higher priority connections are used first.")}>
            <PhoneSwitch
              label={t("Enabled")}
              on={settings().srt.connectionPrioritiesEnabled}
              disabled={props.remote.disabled("setSrtConnectionPrioritiesEnabled")}
              onToggle={(enabled) =>
                void props.remote.control({ setSrtConnectionPrioritiesEnabled: { enabled } })
              }
            />
          </Group>
          <Show
            when={settings().srt.connectionPriorities.length > 0}
            fallback={<Empty text={t("The stream has no connection priorities.")} />}
          >
            <Group>
              <For keyed={false} each={settings().srt.connectionPriorities}>
                {(connection) => {
                  const key = () => `setSrtConnectionPriority:${connection().id}`;
                  return (
                    <div class="flex flex-col">
                      <PhoneSwitch
                        label={connection().name}
                        on={connection().enabled}
                        disabled={props.remote.disabled(key())}
                        onToggle={(enabled) =>
                          void props.remote.control({
                            setSrtConnectionPriority: {
                              id: connection().id,
                              priority: connection().priority,
                              enabled,
                            },
                          })
                        }
                      />
                      <div class="flex items-center gap-3 px-4 pb-3">
                        <input
                          type="range"
                          min="1"
                          max="10"
                          step="1"
                          aria-label={t("Priority")}
                          class="flex-1 accent-phone-tint"
                          value={connection().priority}
                          disabled={props.remote.disabled(key()) || !connection().enabled}
                          onChange={async (event) => {
                            const slider = event.currentTarget;
                            await props.remote.control({
                              setSrtConnectionPriority: {
                                id: connection().id,
                                priority: Number(slider.value),
                                enabled: connection().enabled,
                              },
                            });
                            slider.value = String(connection().priority);
                          }}
                        />
                        <span class="w-5 text-right text-[15px]">{connection().priority}</span>
                      </div>
                    </div>
                  );
                }}
              </For>
            </Group>
          </Show>
        </>
      )}
    </Show>
  );
}

function AutoSceneSwitchers(props: { remote: Remote }) {
  const switchers = () => props.remote.settings?.autoSceneSwitchers ?? [];
  return (
    <Choices
      items={[{ id: "", name: t("Off") }, ...switchers()]}
      selected={props.remote.state.autoSceneSwitcher?.id ?? ""}
      icon="shuffle"
      disabled={props.remote.disabled("setAutoSceneSwitcher")}
      onPick={(id) => void props.remote.control({ setAutoSceneSwitcher: id === "" ? {} : { id } })}
    />
  );
}

function Macros(props: { remote: Remote }) {
  const macros = () => props.remote.state.macros ?? [];
  return (
    <Show when={macros().length > 0} fallback={<Empty text={t("No macros.")} />}>
      <Group>
        <For keyed={false} each={macros()}>
          {(macro) => (
            <div class={rowClass}>
              <Icon name="list" class="size-[18px] shrink-0 text-phone-tint" />
              <span class="min-w-0 flex-1 truncate">{macro().name}</span>
              <Show when={macro().running}>
                <span class="size-[8px] rounded-full bg-phone-switch" />
              </Show>
              <button
                type="button"
                class="text-phone-tint disabled:opacity-50"
                disabled={props.remote.disabled(
                  `${macro().running ? "stopMacro" : "startMacro"}:${macro().id}`,
                )}
                onClick={() =>
                  void props.remote.control(
                    macro().running
                      ? { stopMacro: { id: macro().id } }
                      : { startMacro: { id: macro().id } },
                  )
                }
              >
                {macro().running ? t("Stop") : t("Run")}
              </button>
            </div>
          )}
        </For>
      </Group>
    </Show>
  );
}

function ImageButton(props: {
  image: string;
  name: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      class="flex min-w-0 flex-col items-center gap-1 rounded-[8px] bg-phone-row px-1.5 py-[7px] text-phone-tint disabled:opacity-50"
      disabled={props.disabled}
      onClick={() => props.onPress()}
    >
      <img src={props.image} alt="" class="h-[50px] object-contain" />
      <span class="w-full truncate text-center text-[12px] leading-[16px]">{props.name}</span>
    </button>
  );
}

function ReactionsSection(props: {
  remote: Remote;
  apple: boolean;
  header: string;
  footer: string;
}) {
  return (
    <div class="flex flex-col">
      <span class="px-4 pb-1.5 text-[13px] text-phone-border uppercase">{props.header}</span>
      <div class="grid grid-cols-3 gap-2">
        <For
          each={macroReactions().filter(
            (reaction) => appleReactions.includes(reaction.id) === props.apple,
          )}
        >
          {(reaction) => (
            <ImageButton
              image={reactionImage(reaction.image)}
              name={reaction.name}
              disabled={props.remote.disabled("triggerReaction")}
              onPress={() =>
                void props.remote.control({
                  triggerReaction: {
                    reaction: { [reaction.id]: {} } as Record<MoblinReaction, object>,
                  },
                })
              }
            />
          )}
        </For>
      </div>
      <span class="px-4 pt-1.5 text-[13px] text-phone-border">{props.footer}</span>
    </div>
  );
}

function SoundBoard(props: { remote: Remote }) {
  return (
    <For each={soundBoardGroups}>
      {(group) => (
        <div class="flex flex-col">
          <span class="px-4 pb-1.5 text-[13px] text-phone-border uppercase">{group.name}</span>
          <div class="grid grid-cols-3 gap-2">
            <For each={group.effects}>
              {(effect) => (
                <ImageButton
                  image={effectImage(effect)}
                  name={effectName(effect)}
                  disabled={props.remote.disabled("effect")}
                  onPress={() => void props.remote.effect(effect)}
                />
              )}
            </For>
          </div>
        </div>
      )}
    </For>
  );
}

function Reactions(props: { remote: Remote }) {
  return (
    <>
      <ReactionsSection
        remote={props.remote}
        apple={true}
        header="Apple"
        footer={t("Only works with the front camera.")}
      />
      <ReactionsSection
        remote={props.remote}
        apple={false}
        header="Moblin"
        footer={t("Only works on faces in video sources with face effects enabled.")}
      />
      <FeatureVideosSection videos={[featureVideos.reactions]} />
    </>
  );
}

type CloudWidgetKind = "alerts" | "wheelOfLuck" | "media";

const cloudWidgetControl = (kind: CloudWidgetKind, id: string): Control => {
  const body = id === "" ? {} : { id };
  return kind === "alerts"
    ? { setMoblinCloudAlertsWidget: body }
    : kind === "wheelOfLuck"
      ? { setMoblinCloudWheelOfLuckWidget: body }
      : { setTipsMediaShareWidget: body };
};

type CloudWidgets = Record<CloudWidgetKind, Named[]>;

const cloudWidgetsOf = (widgets: { id: string; name: string; type: string }[]): CloudWidgets => {
  const ofType = (type: string) =>
    widgets.filter((widget) => widget.type === type).map(({ id, name }) => ({ id, name }));
  return {
    alerts: ofType("Alerts"),
    wheelOfLuck: ofType("Wheel of luck"),
    media: ofType("Browser"),
  };
};

function CloudWidgetChoices(props: {
  remote: Remote;
  kind: CloudWidgetKind;
  widgets: CloudWidgets;
}) {
  const cloud = () => props.remote.settings?.tips ?? props.remote.settings?.moblinCloud;
  const picked = () =>
    (props.kind === "alerts"
      ? cloud()?.alertsWidgetId
      : props.kind === "wheelOfLuck"
        ? cloud()?.wheelOfLuckWidgetId
        : cloud()?.mediaShareWidgetId) ?? "";
  const key = () =>
    props.kind === "alerts"
      ? "setMoblinCloudAlertsWidget"
      : props.kind === "wheelOfLuck"
        ? "setMoblinCloudWheelOfLuckWidget"
        : "setTipsMediaShareWidget";
  return (
    <Errored fallback={<Empty text={t("Couldn't load the widgets.")} />}>
      <LoadingBoundary fallback={<Loading />}>
        <Choices
          items={[{ id: "", name: t("None") }, ...props.widgets[props.kind]]}
          selected={picked()}
          disabled={props.remote.disabled(key())}
          footer={
            props.kind === "alerts"
              ? t(
                  "Alerts widget that shows messages on stream. Messages always show in chat. Create one in the scene editor and add it to the scenes you stream with.",
                )
              : props.kind === "wheelOfLuck"
                ? t(
                    "Wheel of luck widget that viewers spin. Viewers can only spin while one is picked. Create one in the scene editor and add it to the scenes you stream with.",
                  )
                : t(
                    "Browser widget that plays the YouTube videos and Twitch clips viewers send, instead of its own page. Viewers can only send videos while one is picked. Create one in the scene editor and add it to the scenes you stream with.",
                  )
          }
          onPick={(id) => void props.remote.control(cloudWidgetControl(props.kind, id))}
        />
      </LoadingBoundary>
    </Errored>
  );
}

function MoblinCloud(props: {
  remote: Remote;
  widgets: CloudWidgets;
  onOpen: (kind: CloudWidgetKind) => void;
}) {
  const name = (kind: CloudWidgetKind, id: string | undefined) =>
    id === undefined
      ? t("None")
      : (props.widgets[kind].find((widget) => widget.id === id)?.name ?? t("Unknown widget"));
  const pendingName = (_kind: CloudWidgetKind, id: string | undefined) =>
    id === undefined ? t("None") : "…";
  return (
    <Show when={props.remote.settings} fallback={<Loading />}>
      {(settings) => (
        <Show
          when={settings().tips ?? settings().moblinCloud}
          fallback={
            <Empty
              text={t("This Moblin does not share its Moblin Cloud settings. Update Moblin.")}
            />
          }
        >
          {(cloud) => {
            const rows = (name: (kind: CloudWidgetKind, id: string | undefined) => string) => (
              <Group footer={t("The widgets that show what viewers do on your Moblin Cloud page.")}>
                <NavRow
                  icon="chat"
                  label={t("Message")}
                  detail={name("alerts", cloud().alertsWidgetId)}
                  onClick={() => props.onOpen("alerts")}
                />
                <NavRow
                  icon="wheel"
                  label={t("Wheel of luck")}
                  detail={name("wheelOfLuck", cloud().wheelOfLuckWidgetId)}
                  onClick={() => props.onOpen("wheelOfLuck")}
                />
                <NavRow
                  icon="play-rectangle"
                  label={t("Media share")}
                  detail={name("media", cloud().mediaShareWidgetId)}
                  onClick={() => props.onOpen("media")}
                />
              </Group>
            );
            return (
              <Errored fallback={rows(pendingName)}>
                <LoadingBoundary fallback={rows(pendingName)}>{rows(name)}</LoadingBoundary>
              </Errored>
            );
          }}
        </Show>
      )}
    </Show>
  );
}

type SettingsPage =
  | "root"
  | "streams"
  | "chat"
  | "audio"
  | "display"
  | "camera"
  | "location"
  | "ingests"
  | "macros"
  | "moblinCloud"
  | "helpAndSupport"
  | "alerts"
  | "wheelOfLuck"
  | "media";

function Settings(props: { remote: Remote }) {
  const [page, setPage] = createSignal<SettingsPage>("root");
  const titles = (): Record<SettingsPage, string> => ({
    root: t("Settings"),
    streams: t("Streams"),
    chat: t("Chat"),
    audio: t("Audio"),
    display: t("Display"),
    camera: t("Camera"),
    location: t("Location"),
    ingests: t("Ingests"),
    macros: t("Macros"),
    moblinCloud: t("Moblin Cloud"),
    helpAndSupport: t("Help and support"),
    alerts: t("Message"),
    wheelOfLuck: t("Wheel of luck"),
    media: t("Media share"),
  });
  const parents: Record<SettingsPage, SettingsPage> = {
    root: "root",
    streams: "root",
    chat: "root",
    audio: "root",
    display: "root",
    camera: "root",
    location: "root",
    ingests: "root",
    macros: "root",
    moblinCloud: "root",
    helpAndSupport: "root",
    alerts: "moblinCloud",
    wheelOfLuck: "moblinCloud",
    media: "moblinCloud",
  };
  const parent = () => parents[page()];
  const widgets = createMemo(
    async () => {
      const request = props.remote.request;
      if (!request) {
        throw new Error("no requests");
      }
      const answer = await request<{ widgets: { id: string; name: string; type: string }[] }>({
        getWidgets: {},
      });
      return cloudWidgetsOf(answer.widgets);
    },
    { lazy: true },
  );
  const loadingPage = () => (
    <PanelView
      title={titles()[page()]}
      back={{ label: titles().root, onBack: () => setPage("root") }}
    >
      <Loading />
    </PanelView>
  );
  return (
    <Switch>
      <Match when={page() === "streams"}>
        <LoadingBoundary fallback={loadingPage()}>
          <StreamsSettings remote={props.remote} onBack={() => setPage("root")} />
        </LoadingBoundary>
      </Match>
      <Match when={page() === "chat"}>
        <LoadingBoundary fallback={loadingPage()}>
          <ChatSettings remote={props.remote} onBack={() => setPage("root")} />
        </LoadingBoundary>
      </Match>
      <Match when={page() === "audio"}>
        <LoadingBoundary fallback={loadingPage()}>
          <AudioSettings remote={props.remote} onBack={() => setPage("root")} />
        </LoadingBoundary>
      </Match>
      <Match when={page() === "display"}>
        <LoadingBoundary fallback={loadingPage()}>
          <DisplaySettings remote={props.remote} onBack={() => setPage("root")} />
        </LoadingBoundary>
      </Match>
      <Match when={page() === "camera"}>
        <LoadingBoundary fallback={loadingPage()}>
          <CameraSettings remote={props.remote} onBack={() => setPage("root")} />
        </LoadingBoundary>
      </Match>
      <Match when={page() === "location"}>
        <LoadingBoundary fallback={loadingPage()}>
          <LocationSettings remote={props.remote} onBack={() => setPage("root")} />
        </LoadingBoundary>
      </Match>
      <Match when={page() === "ingests"}>
        <LoadingBoundary fallback={loadingPage()}>
          <IngestsSettings remote={props.remote} onBack={() => setPage("root")} />
        </LoadingBoundary>
      </Match>
      <Match when={page() === "macros"}>
        <LoadingBoundary fallback={loadingPage()}>
          <MacrosSettings remote={props.remote} onBack={() => setPage("root")} />
        </LoadingBoundary>
      </Match>
      <Match when={true}>
        <PanelView
          title={titles()[page()]}
          back={
            page() === "root"
              ? undefined
              : { label: titles()[parent()], onBack: () => setPage(parent()) }
          }
        >
          <Switch>
            <Match when={page() === "root"}>
              <Group footer={t("Only the settings Moblin shares over remote control are here.")}>
                <NavRow icon="broadcast" label={t("Streams")} onClick={() => setPage("streams")} />
                <NavRow icon="chat" label={t("Chat")} onClick={() => setPage("chat")} />
                <NavRow icon="screen" label={t("Display")} onClick={() => setPage("display")} />
                <NavRow icon="camera" label={t("Camera")} onClick={() => setPage("camera")} />
                <NavRow icon="waveform" label={t("Audio")} onClick={() => setPage("audio")} />
                <NavRow icon="list" label={t("Macros")} onClick={() => setPage("macros")} />
                <NavRow icon="location" label={t("Location")} onClick={() => setPage("location")} />
                <NavRow icon="server" label={t("Ingests")} onClick={() => setPage("ingests")} />
                <NavRow
                  icon="cloud"
                  label={t("Moblin Cloud")}
                  onClick={() => setPage("moblinCloud")}
                />
              </Group>
              <Group>
                <NavRow
                  icon="question-circle"
                  label={t("Help and support")}
                  onClick={() => setPage("helpAndSupport")}
                />
              </Group>
            </Match>
            <Match when={page() === "helpAndSupport"}>
              <Group
                footer={t(
                  "Feel free to join Moblin Discord server or write an issue on Github if you need help or want to give feedback.",
                )}
              >
                <a class={rowClass} href={links.discord} target="_blank" rel="noreferrer">
                  <Icon name="discord" class="size-[18px] shrink-0 text-phone-tint" />
                  <span class="min-w-0 flex-1 truncate">Discord</span>
                </a>
                <a class={rowClass} href={links.github} target="_blank" rel="noreferrer">
                  <Icon name="github" class="size-[18px] shrink-0 text-phone-tint" />
                  <span class="min-w-0 flex-1 truncate">Github</span>
                </a>
              </Group>
              <FeatureVideosGrid header={t("Videos")} videos={allFeatureVideos} />
            </Match>
            <Match when={page() === "moblinCloud"}>
              <MoblinCloud remote={props.remote} widgets={widgets()} onOpen={setPage} />
            </Match>
            <Match when={page() === "alerts"}>
              <CloudWidgetChoices remote={props.remote} kind="alerts" widgets={widgets()} />
            </Match>
            <Match when={page() === "wheelOfLuck"}>
              <CloudWidgetChoices remote={props.remote} kind="wheelOfLuck" widgets={widgets()} />
            </Match>
            <Match when={page() === "media"}>
              <CloudWidgetChoices remote={props.remote} kind="media" widgets={widgets()} />
            </Match>
          </Switch>
        </PanelView>
      </Match>
    </Switch>
  );
}

type PanelsProps = {
  panel: Panel;
  remote: Remote;
  editor: Editor | null;
  onOpenSceneEditor: () => void;
};

function WidgetsPanel(props: PanelsProps & { controlsOnly: boolean }) {
  return (
    <Show
      when={props.editor}
      fallback={
        <PanelView title={props.controlsOnly ? t("Widget controls") : t("Scene widgets")}>
          <Loading />
        </PanelView>
      }
    >
      {(editor) => (
        <SceneWidgetsPanel
          editor={editor()}
          sceneId={props.remote.state.scene}
          controlsOnly={props.controlsOnly}
          onOpenSceneEditor={props.onOpenSceneEditor}
        />
      )}
    </Show>
  );
}

export default function Panels(props: PanelsProps) {
  return (
    <Switch>
      <Match when={props.panel === "sceneWidgets"}>
        <WidgetsPanel {...props} controlsOnly={false} />
      </Match>
      <Match when={props.panel === "widgetControls"}>
        <WidgetsPanel {...props} controlsOnly />
      </Match>
      <Match when={props.panel === "mic"}>
        <PanelView title={t("Mic")}>
          <Mics remote={props.remote} footer={t("Highest priority mic at the top of the list.")} />
        </PanelView>
      </Match>
      <Match when={props.panel === "bitrate"}>
        <PanelView title={t("Bitrate")}>
          <Bitrates remote={props.remote} />
        </PanelView>
      </Match>
      <Match when={props.panel === "priorities"}>
        <PanelView title={t("Connection priorities")}>
          <Priorities remote={props.remote} />
        </PanelView>
      </Match>
      <Match when={props.panel === "autoSceneSwitcher"}>
        <PanelView title={t("Auto scene switcher")}>
          <AutoSceneSwitchers remote={props.remote} />
        </PanelView>
      </Match>
      <Match when={props.panel === "macros"}>
        <PanelView title={t("Macros")}>
          <Macros remote={props.remote} />
        </PanelView>
      </Match>
      <Match when={props.panel === "reactions"}>
        <PanelView title={t("Reactions")}>
          <Reactions remote={props.remote} />
        </PanelView>
      </Match>
      <Match when={props.panel === "soundBoard"}>
        <PanelView title={t("Sound board")}>
          <SoundBoard remote={props.remote} />
        </PanelView>
      </Match>
      <Match when={props.panel === "settings"}>
        <Settings remote={props.remote} />
      </Match>
    </Switch>
  );
}
