import { Show } from "solid-js";
import { Secret, Section, TextRow } from "../sceneEditor/Form";
import { cleanUrl, isValidWebSocketUrl } from "../../data/streamUrls";
import { type StreamFormProps, showAllSettings, StreamToggle } from "./shared";
import { t } from "../../i18n";

export function ObsRemoteControlSettings(props: StreamFormProps) {
  return (
    <>
      <Section header={t("WebSocket")}>
        <Secret allowed={props.remote.secrets} label={t("URL")}>
          <TextRow
            stack={props.stack}
            label={t("URL")}
            value={props.stream.obsWebSocketUrl}
            footers={[t("For example ws://232.32.45.332:4567.")]}
            validate={(value) => isValidWebSocketUrl(value) ?? isValidWebSocketUrl(cleanUrl(value))}
            onSubmit={(value) =>
              props.edit((draft) => {
                draft.obsWebSocketUrl = cleanUrl(value);
              })
            }
          />
        </Secret>
        <Secret allowed={props.remote.secrets} label={t("Password")}>
          <TextRow
            stack={props.stack}
            label={t("Password")}
            value={props.stream.obsWebSocketPassword}
            masked
            onSubmit={(value) =>
              props.edit((draft) => {
                draft.obsWebSocketPassword = value;
              })
            }
          />
        </Secret>
      </Section>
      <Section
        footer={t(
          "Moblin will periodically try to switch to the BRB scene if the stream is likely broken, and back to the main scene once everything seems to work again.",
        )}
      >
        <TextRow
          stack={props.stack}
          label={t("Main scene")}
          value={props.stream.obsMainScene}
          onSubmit={(value) =>
            props.edit((draft) => {
              draft.obsMainScene = value;
            })
          }
        />
        <TextRow
          stack={props.stack}
          label={t("BRB scene")}
          value={props.stream.obsBrbScene}
          onSubmit={(value) =>
            props.edit((draft) => {
              draft.obsBrbScene = value;
            })
          }
        />
        <StreamToggle
          form={props}
          label={t("Streaming directly to OBS")}
          field="streamingDirectlyToObs"
        />
      </Section>
      <Show when={showAllSettings(props)}>
        <Section
          footer={t(
            "Moblin will switch to the BRB scene configured above when the current scene's SRT(LA) or RTMP video source is disconnected. Typically enable when using Moblin as SRT(LA) server at home, streaming to OBS on the same computer.",
          )}
        >
          <StreamToggle
            form={props}
            label={t("BRB scene when video source is broken")}
            field="obsBrbSceneVideoSourceBroken"
            disabled={props.stream.obsBrbScene === ""}
          />
        </Section>
      </Show>
      <Section footer={t("The name of the Source in OBS that receives the stream from Moblin.")}>
        <TextRow
          stack={props.stack}
          label={t("Source name")}
          value={props.stream.obsSourceName}
          onSubmit={(value) =>
            props.edit((draft) => {
              draft.obsSourceName = value;
            })
          }
        />
      </Section>
      <Show when={showAllSettings(props)}>
        <Section>
          <StreamToggle
            form={props}
            label={t("Auto start streaming when going live")}
            field="obsAutoStartStream"
          />
          <StreamToggle
            form={props}
            label={t("Auto stop streaming when ending stream")}
            field="obsAutoStopStream"
          />
        </Section>
        <Section>
          <StreamToggle
            form={props}
            label={t("Auto start recording when going live")}
            field="obsAutoStartRecording"
          />
          <StreamToggle
            form={props}
            label={t("Auto stop recording when ending stream")}
            field="obsAutoStopRecording"
          />
        </Section>
      </Show>
    </>
  );
}
