import { Show } from "solid-js";
import { ButtonRow, Section, ToggleRow } from "../../sceneEditor/Form";
import { ExternalLink, Field, type WizardPageProps } from "./shared";
import { links } from "../../../data/links";
import { t, tRich } from "../../../i18n";

export function General(props: WizardPageProps) {
  const wizard = props.wizard;
  const name = () => wizard.state.name.trim();
  return (
    <>
      <Field
        header={t("Stream name")}
        value={wizard.state.name}
        placeholder={t("Name")}
        onInput={(name) => wizard.update({ name })}
      />
      <Show
        when={wizard.state.platform === "mobcam"}
        fallback={
          <Section footer={t("Live stream and record when the app is in background mode.")}>
            <ToggleRow
              label={t("Background streaming")}
              on={wizard.state.backgroundStreaming}
              onToggle={(on) => wizard.update({ backgroundStreaming: on })}
            />
          </Section>
        }
      >
        <Section footer={t("Automatically go live when the app enters foreground.")}>
          <ToggleRow
            label={t("Auto go live")}
            on={wizard.state.autoGoLive}
            onToggle={(on) => wizard.update({ autoGoLive: on })}
          />
        </Section>
      </Show>
      <Section>
        <ToggleRow
          label={t("Send Go live notification to Moblin website")}
          on={wizard.state.goLiveNotificationMoblinWebsite}
          onToggle={(on) => wizard.update({ goLiveNotificationMoblinWebsite: on })}
        >
          <span class="min-w-0 flex-1">
            {tRich("Send Go live notification to {link}", {
              link: (
                <ExternalLink href={`${links.website}/#streamers`}>
                  {t("Moblin website")}
                </ExternalLink>
              ),
            })}
          </span>
        </ToggleRow>
      </Section>
      <Section>
        <ButtonRow
          label={t("Create")}
          disabled={name() === "" || wizard.uniqueName(name()) !== name()}
          onClick={() => wizard.create()}
        />
      </Section>
    </>
  );
}
