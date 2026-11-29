import { For, Show } from "solid-js";
import Icon from "../../../Icon";
import { ButtonRow, LinkRow, PlainRow, Section, useReadOnly } from "../../Form";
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
  const readOnly = useReadOnly();
  return (
    <Section footer={t("TTS Monster and ElevenLabs voices are picked on the phone.")}>
      <For each={props.languages}>
        {(entry) => (
          <LinkRow
            label={languageName(entry.language)}
            value={selectedVoiceName(entry.voices, props.voices[entry.language])}
            onClick={() =>
              props.stack.push({
                title: languageName(entry.language),
                render: () => (
                  <>
                    <Section>
                      <For each={entry.voices}>
                        {(voice) => (
                          <button
                            type="button"
                            class="flex min-h-[44px] w-full items-center gap-3 px-4 py-2 text-left text-[17px] disabled:opacity-50"
                            disabled={readOnly()}
                            onClick={() =>
                              props.onPick(entry.language, {
                                ...defaultVoice(),
                                apple: { voice: voice.identifier },
                              })
                            }
                          >
                            <span class="min-w-0 flex-1 truncate">
                              {voiceLabel(voiceFlag(voice.language), voice.name)}
                            </span>
                            <Show
                              when={isAppleVoice(props.voices[entry.language], voice.identifier)}
                            >
                              <Icon name="check" class="size-[18px] text-phone-tint" />
                            </Show>
                          </button>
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
                ),
              })
            }
          />
        )}
      </For>
    </Section>
  );
}
