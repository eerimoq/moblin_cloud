import { Section, TextRow, setter } from "../sceneEditor/Form";
import { isValidWebSocketUrl } from "../../data/streamUrls";
import type { StreamFormProps } from "./shared";
import { t } from "../../i18n";

export function OpenStreamingPlatformSettings(props: StreamFormProps) {
  return (
    <Section>
      <TextRow
        stack={props.stack}
        label={t("URL")}
        value={props.stream.openStreamingPlatformUrl}
        placeholder="ws://foo.org:5443/ws"
        validate={isValidWebSocketUrl}
        onSubmit={setter(props.edit, "openStreamingPlatformUrl")}
      />
      <TextRow
        stack={props.stack}
        label={t("Channel id")}
        value={props.stream.openStreamingPlatformChannelId}
        placeholder="4e9f02fc-cee9-4d1c-b4b5-99b9496375c8"
        onSubmit={setter(props.edit, "openStreamingPlatformChannelId")}
      />
    </Section>
  );
}
