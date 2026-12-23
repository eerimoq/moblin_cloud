import { createStore } from "solid-js";
import { LinkRow, Section } from "../../sceneEditor/Form";
import type { Stack } from "../../sceneEditor/Stack";
import { Custom } from "./Custom";
import { Mobcam } from "./Mobcam";
import { Kick, Obs, Soop, Twitch, YouTube } from "./Platforms";
import { pushPage, type Wizard, type WizardPageProps } from "./shared";
import type { Streams } from "../store";
import { makeUniqueName } from "../../../data/moblinSettings";
import type { SettingsStream } from "../../../data/moblinStreamSettings";
import { createStreamFromWizard, defaultWizard } from "../../../data/streamWizard";
import { t } from "../../../i18n";

export const createWizard = (
  streams: Streams,
  stack: Stack,
  highestBitrate: () => number | undefined,
  onCreated: (stream: SettingsStream) => void,
): Wizard => {
  const [state, setState] = createStore(defaultWizard());
  return {
    state,
    update: (change) =>
      setState((draft) => {
        Object.assign(draft, change);
      }),
    stack,
    uniqueName: (name) => makeUniqueName(name, streams.names()),
    create: () => onCreated(createStreamFromWizard(state, highestBitrate())),
  };
};

export function StreamWizard(props: WizardPageProps) {
  const wizard = props.wizard;
  return (
    <>
      <Section header={t("Platform to stream to")}>
        <LinkRow label={t("Twitch")} onClick={() => pushPage(wizard, t("Twitch"), Twitch)} />
        <LinkRow label={t("Kick")} onClick={() => pushPage(wizard, t("Kick"), Kick)} />
        <LinkRow label={t("YouTube")} onClick={() => pushPage(wizard, t("YouTube"), YouTube)} />
        <LinkRow label={t("SOOP")} onClick={() => pushPage(wizard, t("SOOP"), Soop)} />
        <LinkRow label={t("OBS")} onClick={() => pushPage(wizard, t("OBS"), Obs)} />
      </Section>
      <Section>
        <LinkRow label={t("Mobcam")} onClick={() => pushPage(wizard, t("Mobcam"), Mobcam)} />
      </Section>
      <Section footer={t("For advanced users or if your platform is not in the list above.")}>
        <LinkRow label={t("Custom")} onClick={() => pushPage(wizard, t("Custom"), Custom)} />
      </Section>
    </>
  );
}
