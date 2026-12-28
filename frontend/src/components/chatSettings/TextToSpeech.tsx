import { Show } from "solid-js";
import { PickerRow, Secret, Section, TextRow, setter, PageRow } from "../sceneEditor/Form";
import { languageName, VoicesPage } from "../sceneEditor/settings/widgets/Voices";
import { ChatSlider, ChatToggle, type ChatFormProps } from "./ChatSettings";
import { t } from "../../i18n";

export function TextToSpeechSettings(props: ChatFormProps) {
  const languages = () => props.options?.appleVoices ?? [];
  return (
    <>
      <Section header={t("Voice")}>
        <PageRow
          stack={props.stack}
          label={t("Voices")}
          render={() => (
            <VoicesPage
              stack={props.stack}
              languages={languages()}
              voices={props.chat.textToSpeechLanguageVoices}
              onPick={(language, voice) =>
                props.edit((draft) => {
                  if (voice) {
                    draft.textToSpeechLanguageVoices[language] = voice;
                  } else {
                    delete draft.textToSpeechLanguageVoices[language];
                  }
                })
              }
            />
          )}
        />
        <ChatSlider
          form={props}
          label={t("Volume")}
          field="textToSpeechSayVolume"
          minimum={0.3}
          maximum={1}
          step={0.01}
        />
        <ChatSlider
          form={props}
          label={t("Speed")}
          field="textToSpeechRate"
          minimum={0.3}
          maximum={0.6}
          step={0.01}
        />
        <Secret allowed={props.remote.secrets} label={t("TTS.Monster API token")}>
          <TextRow
            stack={props.stack}
            label={t("TTS.Monster API token")}
            value={props.chat.ttsMonster.apiToken}
            masked
            onSubmit={setter(props.edit, "ttsMonster", "apiToken")}
          />
        </Secret>
        <Secret allowed={props.remote.secrets} label={t("ElevenLabs API key")}>
          <TextRow
            stack={props.stack}
            label={t("ElevenLabs API key")}
            value={props.chat.elevenLabs.apiKey}
            masked
            onSubmit={setter(props.edit, "elevenLabs", "apiKey")}
          />
        </Secret>
      </Section>
      <Section header={t("Pause between messages")}>
        <ChatSlider
          form={props}
          field="textToSpeechPauseBetweenMessages"
          minimum={0.5}
          maximum={15}
          step={0.5}
          format={(value) => t("{seconds} s", { seconds: value.toFixed(1) })}
        />
      </Section>
      <Section footer={t("Subscribers only is not available for all platforms.")}>
        <PickerRow
          stack={props.stack}
          label={t("Default language")}
          items={[
            { id: "", name: t("App language") },
            ...languages().map((entry) => ({
              id: entry.language,
              name: languageName(entry.language),
            })),
          ]}
          selected={props.chat.textToSpeechDefaultLanguage ?? ""}
          onPick={(id) =>
            props.edit((draft) => {
              draft.textToSpeechDefaultLanguage = id === "" ? null : id;
            })
          }
        />
        <ChatToggle
          form={props}
          label={t("Detect language per message")}
          field="textToSpeechDetectLanguagePerMessage"
        />
        <ChatToggle form={props} label={t("Say username")} field="textToSpeechSayUsername" />
        <ChatToggle form={props} label={t("Say emotes")} field="textToSpeechSayEmotes" />
        <ChatToggle
          form={props}
          label={t("Subscribers only")}
          field="textToSpeechSubscribersOnly"
        />
      </Section>
      <Section footer={t("Also say messages from other channels in a shared chat session.")}>
        <ChatToggle form={props} label={t("Shared chat")} field="textToSpeechSharedChat" />
      </Section>
      <Section footer={t("Do not say messages that are likely spam or bot commands.")}>
        <ChatToggle form={props} label={t("Filter")} field="textToSpeechFilter" />
      </Section>
      <Section
        footer={t("Do not say messages that contains mentions, except when you are mentioned.")}
      >
        <ChatToggle form={props} label={t("Filter mentions")} field="textToSpeechFilterMentions" />
        <Show when={props.chat.textToSpeechFilterMentions}>
          <ChatToggle
            form={props}
            label={t("Only at the start of the message")}
            field="textToSpeechFilterMentionsOnlyAtStart"
          />
        </Show>
      </Section>
      <Section
        footer={t("Only say messages when a Bluetooth speaker or headset is the audio output.")}
      >
        <ChatToggle
          form={props}
          label={t("Bluetooth speaker only")}
          field="textToSpeechBluetoothSpeakerOnly"
        />
      </Section>
    </>
  );
}
