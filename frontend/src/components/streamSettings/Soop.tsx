import { Section, TextRow, FooterLines, setter } from "../sceneEditor/Form";
import type { StreamFormProps } from "./shared";
import { t } from "../../i18n";

export function SoopSettings(props: StreamFormProps) {
  return (
    <Section
      footer={
        <FooterLines
          lines={[
            t("Very experimental and very secret!"),
            "",
            t(
              "Find your channel name (myChannelName) and video id (myVideoId) in your stream's URL.",
            ),
            t("Example URL: https://play.sooplive.co.kr/myChannelName/myVideoId"),
          ]}
        />
      }
    >
      <TextRow
        stack={props.stack}
        label={t("Channel name")}
        value={props.stream.afreecaTvChannelName}
        onSubmit={setter(props.edit, "afreecaTvChannelName")}
      />
      <TextRow
        stack={props.stack}
        label={t("Video id")}
        value={props.stream.afreecaTvStreamId}
        onSubmit={setter(props.edit, "afreecaTvStreamId")}
      />
    </Section>
  );
}
