import { FeatureVideosSection, Section, ValueRow, FooterLines } from "../sceneEditor/Form";
import { featureVideos } from "../../data/featureVideos";
import { mobcamStreamPort } from "../../data/moblinStreamSettings";
import { urlPort } from "../../data/streamUrls";
import { MobcamLowestLatency } from "./MobcamLowestLatency";
import type { StreamFormProps } from "./shared";
import { t } from "../../i18n";

export function MobcamSettings(props: StreamFormProps) {
  const port = () => {
    const port = urlPort(props.stream.url);
    return port === null || port > 65535 ? mobcamStreamPort : port;
  };
  return (
    <>
      <Section
        footer={
          <FooterLines
            lines={[
              t(
                "Connect this device to a computer with a USB cable and run the Moblin Mobcam host tool on the computer to receive the stream. The computer connects to the port above over the cable.",
              ),
              "",
              t("Change the port by editing the URL."),
            ]}
          />
        }
      >
        <ValueRow label={t("Port")} value={String(port())} />
      </Section>
      <MobcamLowestLatency />
      <FeatureVideosSection videos={[featureVideos.webcamInObs]} />
    </>
  );
}
