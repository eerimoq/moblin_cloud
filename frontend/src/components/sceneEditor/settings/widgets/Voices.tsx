import { For } from "solid-js";
import { ButtonRow, CheckRow, PlainRow, Section, PageRow } from "../../Form";
import type { Stack } from "../../Stack";
import {
  defaultVoice,
  type EditorOptions,
  type SettingsVoice,
} from "../../../../data/moblinSettings";
import { language, t } from "../../../../i18n";

export const languageName = (code: string) => {
  try {
    return new Intl.DisplayNames([language], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
};

const voiceFlag = (language: string) => {
  const region = language.split(/[-_]/)[1] ?? "";
  return /^[A-Z]{2}$/.test(region)
    ? String.fromCodePoint(...[...region].map((letter) => 127397 + letter.charCodeAt(0)))
    : "";
};

const voiceLabel = (flag: string, name: string) => (flag === "" ? name : `${flag} ${name}`);

const isAppleVoice = (voice: SettingsVoice | undefined, identifier: string) =>
  voice !== undefined && voice.type === "apple" && voice.apple.voice === identifier;

const selectedVoiceName = (
  voices: { name: string; identifier: string }[],
  voice: SettingsVoice | undefined,
) => {
  if (!voice) {
    return undefined;
  }
  switch (voice.type) {
    case "ttsMonster":
      return voice.ttsMonster.name;
    case "elevenLabs":
      return voice.elevenLabs.name;
    default:
      return (
        voices.find((candidate) => candidate.identifier === voice.apple.voice)?.name ?? t("Unknown")
      );
  }
};

export function VoicesPage(props: {
  stack: Stack;
  languages: EditorOptions["appleVoices"];
  voices: Record<string, SettingsVoice>;
  onPick: (language: string, voice: SettingsVoice | undefined) => void;
}) {
  return (
    <Section footer={t("TTS Monster and ElevenLabs voices are picked on the phone.")}>
      <For each={props.languages}>
        {(entry) => (
          <PageRow
            stack={props.stack}
            label={languageName(entry.language)}
            value={selectedVoiceName(entry.voices, props.voices[entry.language])}
            render={() => (
              <>
                <Section>
                  <For each={entry.voices}>
                    {(voice) => (
                      <CheckRow
                        label={voiceLabel(voiceFlag(voice.language), voice.name)}
                        checked={isAppleVoice(props.voices[entry.language], voice.identifier)}
                        onClick={() =>
                          props.onPick(entry.language, {
                            ...defaultVoice(),
                            apple: { voice: voice.identifier },
                          })
                        }
                      />
                    )}
                  </For>
                </Section>
                <Section>
                  <PlainRow>
                    <span>
                      {t(
                        "Download enhanced and premium voices in iOS Settings → Accessibility → Live Speech → Preferred Voices.",
                      )}
                    </span>
                  </PlainRow>
                </Section>
                <Section>
                  <ButtonRow
                    label={t("Reset")}
                    onClick={() => props.onPick(entry.language, undefined)}
                  />
                </Section>
              </>
            )}
          />
        )}
      </For>
    </Section>
  );
}
