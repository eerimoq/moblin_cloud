import { Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import type { IconName } from "../Icon";
import { LinkRow, Secret, Section, TextRow } from "../sceneEditor/Form";
import { NameRow } from "../sceneEditor/settings/SceneSettings";
import { StreamUrlSettings } from "./Url";
import { SrtSettings } from "./Srt";
import { RtmpSettings } from "./Rtmp";
import { RistSettings } from "./Rist";
import { WhipSettings } from "./Whip";
import { MobcamSettings } from "./Mobcam";
import { MultiStreamingRow } from "./MultiStreaming";
import { VideoSettings } from "./Video";
import { AudioSettings } from "./Audio";
import { RecordingSettings } from "./Recording";
import { SnapshotSettings } from "./Snapshot";
import { PreviewStreamSettings } from "./PreviewStream";
import { ReplaySettings } from "./Replay";
import { EmotesSettings } from "./Emotes";
import { GoLiveNotificationSettings } from "./GoLiveNotification";
import { RealtimeIrlSettings } from "./RealtimeIrl";
import { SoopSettings } from "./Soop";
import { OpenStreamingPlatformSettings } from "./OpenStreamingPlatform";
import { ObsRemoteControlSettings } from "./ObsRemoteControl";
import { TwitchSettings } from "./Twitch";
import { KickSettings } from "./Kick";
import { YouTubeSettings } from "./YouTube";
import { streamProtocol } from "../../data/moblinStreamSettings";
import {
  type StreamFormProps,
  sensitive,
  parseFloat32,
  showAllSettings,
  liveOrRecordingDisabled,
  StreamToggle,
  ToggleLinkRow,
} from "./shared";
import { t } from "../../i18n";

function BackgroundStreaming(props: StreamFormProps) {
  return (
    <Section footer={t("Live stream and record when the app is in background mode.")}>
      <ToggleLinkRow
        label={t("Background streaming")}
        on={props.stream.backgroundStreaming}
        onToggle={(on) =>
          props.edit((draft) => {
            draft.backgroundStreaming = on;
          })
        }
        onClick={() =>
          props.stack.push({
            title: t("Background streaming"),
            render: () => (
              <Section footer={t("Make built-in and USB cameras not freeze in background mode.")}>
                <StreamToggle form={props} label={t("Show PiP")} field="backgroundStreamingPiP" />
              </Section>
            ),
          })
        }
      />
    </Section>
  );
}

export function StreamSettings(props: StreamFormProps) {
  const push = (title: string, render: () => JSX.Element) => props.stack.push({ title, render });
  const link = (label: string, render: () => JSX.Element, icon?: IconName, value?: string) => (
    <LinkRow label={label} icon={icon} value={value} onClick={() => push(label, render)} />
  );
  const protocol = () => streamProtocol(props.stream);
  return (
    <>
      <Section>
        <NameRow
          stack={props.stack}
          name={props.stream.name}
          existing={props.streams.names()}
          onSubmit={(name) =>
            props.edit((draft) => {
              draft.name = name;
            })
          }
        />
      </Section>
      <Section header={t("Destination")}>
        <Secret allowed={props.remote.secrets} label={t("URL")}>
          <LinkRow
            label={t("URL")}
            value={sensitive(props.stream.url)}
            onClick={() => push(t("URL"), () => <StreamUrlSettings {...props} />)}
          />
        </Secret>
        <Show when={showAllSettings(props)}>
          <Show when={protocol() === "SRT"}>
            {link(t("SRT(LA)"), () => (
              <SrtSettings {...props} />
            ))}
          </Show>
          <Show when={protocol() === "RTMP"}>
            {link(t("RTMP"), () => (
              <RtmpSettings {...props} />
            ))}
            <MultiStreamingRow {...props} />
          </Show>
          <Show when={protocol() === "RIST"}>
            {link(t("RIST"), () => (
              <RistSettings {...props} />
            ))}
          </Show>
          <Show when={protocol() === "WHIP"}>
            {link(t("WHIP"), () => (
              <WhipSettings {...props} />
            ))}
          </Show>
          <Show when={protocol() === "Mobcam"}>
            {link(t("Mobcam"), () => (
              <MobcamSettings {...props} />
            ))}
          </Show>
        </Show>
      </Section>
      <Section header={t("Media")}>
        {link(t("Video"), () => (
          <VideoSettings {...props} />
        ))}
        <Show when={showAllSettings(props)}>
          {link(t("Audio"), () => (
            <AudioSettings {...props} />
          ))}
          {link(
            t("Recording"),
            () => (
              <RecordingSettings {...props} />
            ),
            "record",
          )}
        </Show>
        {link(
          t("Replay"),
          () => (
            <ReplaySettings {...props} />
          ),
          "play",
        )}
        <Show when={showAllSettings(props)}>
          {link(
            t("Snapshot"),
            () => (
              <SnapshotSettings {...props} />
            ),
            "camera-aperture",
          )}
          {link(
            t("Preview stream"),
            () => (
              <PreviewStreamSettings {...props} />
            ),
            "video-circle",
          )}
        </Show>
        <StreamToggle
          form={props}
          label={t("Portrait")}
          field="portrait"
          disabled={liveOrRecordingDisabled(props)}
        />
      </Section>
      <Section header={t("Streaming platforms")}>
        {link(
          t("Twitch"),
          () => (
            <TwitchSettings {...props} />
          ),
          "twitch",
          props.stream.twitchChannelName,
        )}
        {link(
          t("Kick"),
          () => (
            <KickSettings {...props} />
          ),
          "kick",
          props.stream.kickChannelName,
        )}
        {link(
          t("YouTube"),
          () => (
            <YouTubeSettings {...props} />
          ),
          "youtube",
          props.stream.youTubeHandle,
        )}
        {link(
          t("SOOP"),
          () => (
            <SoopSettings {...props} />
          ),
          undefined,
          props.stream.afreecaTvChannelName,
        )}
        {link(t("Open Streaming Platform"), () => (
          <OpenStreamingPlatformSettings {...props} />
        ))}
      </Section>
      <BackgroundStreaming {...props} />
      <Show when={protocol() === "Mobcam"}>
        <Section footer={t("Automatically go live when the app enters foreground.")}>
          <StreamToggle form={props} label={t("Auto go live")} field="autoGoLive" />
        </Section>
      </Show>
      <Section>
        <ToggleLinkRow
          label={t("OBS remote control")}
          on={props.stream.obsWebSocketEnabled}
          onToggle={(on) =>
            props.edit((draft) => {
              draft.obsWebSocketEnabled = on;
            })
          }
          onClick={() =>
            push(t("OBS remote control"), () => <ObsRemoteControlSettings {...props} />)
          }
        />
        <Show when={showAllSettings(props)}>
          {link(t("Go live notification"), () => (
            <GoLiveNotificationSettings {...props} />
          ))}
          <ToggleLinkRow
            label={t("RealtimeIRL")}
            on={props.stream.realtimeIrlEnabled}
            onToggle={(on) =>
              props.edit((draft) => {
                draft.realtimeIrlEnabled = on;
              })
            }
            onClick={() => push(t("RealtimeIRL"), () => <RealtimeIrlSettings {...props} />)}
          />
        </Show>
        {link(t("Emotes"), () => (
          <EmotesSettings {...props} />
        ))}
      </Section>
      <Show when={showAllSettings(props)}>
        <Section
          footer={t(
            "Estimated viewer delay, for example used to make it easier to take snapshots using the chat bot. It does not delay the stream.",
          )}
        >
          <TextRow
            stack={props.stack}
            label={t("Estimated viewer delay")}
            value={props.stream.estimatedViewerDelay.toFixed(1)}
            display={t("{count} sec", { count: Math.trunc(props.stream.estimatedViewerDelay) })}
            onSubmit={(value) => {
              const delay = parseFloat32(value);
              if (delay === null || delay < 0 || delay > 15) {
                return;
              }
              props.edit((draft) => {
                draft.estimatedViewerDelay = delay;
              });
            }}
          />
        </Section>
      </Show>
    </>
  );
}
