import { createSignal, For, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import Icon from "../../../Icon";
import {
  ButtonRow,
  CheckRow,
  ColorRow,
  FooterLines,
  MenuRow,
  ReorderableList,
  Secret,
  Section,
  SliderRow,
  TextRow,
  ToggleRow,
  useReadOnly,
  ValueRow,
  setter,
  PageRow,
} from "../../Form";
import {
  fontDesignItems,
  fontWeightItems,
  galleryImages,
  gallerySounds,
  validUrl,
  type WidgetFormProps,
} from "./shared";
import { PositioningRectangle } from "./PositioningRectangle";
import { VoicesPage } from "./Voices";
import { CreatePage } from "../../wizards/Sheet";
import type { Editor } from "../../store";
import { asset } from "../../../../asset";
import {
  defaultAlert,
  defaultCheerBits,
  defaultKickGifts,
  newUuid,
  sameId,
  type MediaGalleryItem,
  type SettingsAlert,
  type SettingsWidget,
} from "../../../../data/moblinSettings";
import { isValidNonEmpty } from "../../../../data/streamUrls";
import { language, t } from "../../../../i18n";
import { moved, removeWhere } from "../../../../store";

type AlertPath = (widget: SettingsWidget) => SettingsAlert | undefined;

type AlertProps = WidgetFormProps & { alert: AlertPath };

const editAlert = (props: AlertProps, change: (alert: SettingsAlert) => void) =>
  props.edit((draft) => {
    const alert = props.alert(draft);
    if (alert) {
      change(alert);
    }
  });

const alertSetter = <K extends keyof SettingsAlert>(props: AlertProps, key: K) =>
  setter((change: (alert: SettingsAlert) => void) => editAlert(props, change), key);

const gallery = (editor: Editor) => editor.state.gallery;

const mediaName = (items: MediaGalleryItem[], id: string) =>
  items.find((item) => sameId(item.id, id))?.name ?? "";

const fixAlertMedias = (editor: Editor) => {
  const current = gallery(editor);
  const firstImage = current?.bundledImages[0];
  const firstSound = current?.bundledSounds[0];
  if (!current || !firstImage || !firstSound) {
    return;
  }
  const images = galleryImages(editor);
  const sounds = gallerySounds(editor);
  const missingImage = (alert: SettingsAlert) =>
    !images.some((image) => sameId(image.id, alert.imageId));
  const missingSound = (alert: SettingsAlert) =>
    alert.soundId !== null && !sounds.some((sound) => sameId(sound.id, alert.soundId));
  const alertsOf = (widget: SettingsWidget) => [
    widget.alerts.twitch.follows,
    widget.alerts.twitch.subscriptions,
    ...widget.alerts.chatBot.commands.map((command) => command.alert),
  ];
  const ids = editor.state.widgets
    .filter((widget) =>
      alertsOf(widget).some((alert) => missingImage(alert) || missingSound(alert)),
    )
    .map((widget) => widget.id);
  for (const id of ids) {
    editor.editWidget(id, (draft) => {
      for (const alert of alertsOf(draft)) {
        if (missingImage(alert)) {
          alert.imageId = firstImage.id;
        }
        if (missingSound(alert)) {
          alert.soundId = firstSound.id;
        }
      }
    });
  }
};

function MediaGalleryPage(props: AlertProps & { kind: "images" | "sounds" }) {
  const items = () =>
    gallery(props.editor)?.[props.kind === "images" ? "customImages" : "customSounds"] ?? [];
  return (
    <Section
      footer={
        props.kind === "images"
          ? t("Add and delete images on the phone.")
          : t("Add and delete sounds on the phone.")
      }
    >
      <For each={items()}>
        {(item) => (
          <div class="flex min-h-[44px] items-center px-4 text-[17px]">
            <span class="min-w-0 flex-1 truncate">{item.name}</span>
          </div>
        )}
      </For>
    </Section>
  );
}

function ImageSelectorPage(props: AlertProps) {
  const readOnly = useReadOnly();
  const alert = () => props.alert(props.widget)!;
  const images = () => galleryImages(props.editor);
  return (
    <>
      <Section>
        <For each={images()}>
          {(image) => (
            <button
              type="button"
              class="flex min-h-[54px] w-full items-center gap-3 px-4 py-2 text-left text-[17px] disabled:opacity-50"
              disabled={readOnly()}
              onClick={() =>
                editAlert(props, (draft) => {
                  draft.imageId = image.id;
                })
              }
            >
              <span class="min-w-0 flex-1 truncate">{image.name}</span>
              <Show when={sameId(alert().imageId, image.id)}>
                <Icon name="check" class="size-[18px] text-phone-tint" />
              </Show>
            </button>
          )}
        </For>
      </Section>
      <Section footer={t("Number of times the GIF will be played each alert.")}>
        <SliderRow
          label={t("Repeat")}
          value={alert().imageLoopCount}
          minimum={1}
          maximum={10}
          step={1}
          format={(value) => String(value)}
          onChange={alertSetter(props, "imageLoopCount")}
        />
      </Section>
      <Section>
        <PageRow
          stack={props.stack}
          label={t("My images")}
          render={() => <MediaGalleryPage {...props} kind="images" />}
        />
      </Section>
    </>
  );
}

function SoundSelectorPage(props: AlertProps) {
  const alert = () => props.alert(props.widget)!;
  const sounds = () => gallerySounds(props.editor);
  return (
    <>
      <Section>
        <For each={sounds()}>
          {(sound) => (
            <CheckRow
              label={sound.name}
              checked={sameId(alert().soundId, sound.id)}
              onClick={() =>
                editAlert(props, (draft) => {
                  draft.soundId = sound.id;
                })
              }
            />
          )}
        </For>
        <CheckRow
          label={t("-- None --")}
          checked={alert().soundId === null}
          onClick={() =>
            editAlert(props, (draft) => {
              draft.soundId = null;
            })
          }
        />
      </Section>
      <Section>
        <PageRow
          stack={props.stack}
          label={t("My sounds")}
          render={() => <MediaGalleryPage {...props} kind="sounds" />}
        />
      </Section>
    </>
  );
}

function AlertMedia(props: AlertProps) {
  const alert = () => props.alert(props.widget)!;
  return (
    <>
      <Section header={t("Media")}>
        <MenuRow
          label={t("Type")}
          items={[
            { id: "gifAndSound", name: t("GIF and sound") },
            { id: "video", name: t("Video") },
          ]}
          selected={alert().mediaType}
          onPick={alertSetter(props, "mediaType")}
        />
      </Section>
      <Section
        footer={alert().mediaType === "gifAndSound" ? undefined : t("Pick the video on the phone.")}
      >
        <Show
          when={alert().mediaType === "gifAndSound"}
          fallback={<ValueRow label={t("Video")} value={alert().videoName} />}
        >
          <PageRow
            stack={props.stack}
            label={t("Image")}
            value={mediaName(galleryImages(props.editor), alert().imageId)}
            render={() => <ImageSelectorPage {...props} />}
          />
          <PageRow
            stack={props.stack}
            label={t("Sound")}
            value={
              gallerySounds(props.editor).find((sound) => sameId(sound.id, alert().soundId))
                ?.name ?? t("-- None --")
            }
            render={() => <SoundSelectorPage {...props} />}
          />
        </Show>
      </Section>
    </>
  );
}

function AlertPosition(props: AlertProps) {
  const alert = () => props.alert(props.widget)!;
  return (
    <>
      <Section header={t("Position")}>
        <MenuRow
          label={t("Type")}
          items={[
            { id: "Scene", name: t("Scene") },
            { id: "Face", name: t("Face") },
          ]}
          selected={alert().positionType}
          onPick={alertSetter(props, "positionType")}
        />
      </Section>
      <Show when={alert().positionType === "Face"}>
        <Section>
          <PositioningRectangle
            image={asset("alert-face.png")}
            aspect="515 / 635"
            rect={alert().facePosition}
            onChange={alertSetter(props, "facePosition")}
          />
        </Section>
      </Show>
    </>
  );
}

function AlertColorsAndFont(props: AlertProps) {
  const alert = () => props.alert(props.widget)!;
  const designs = fontDesignItems();
  const weights = fontWeightItems();
  return (
    <Show when={alert().positionType === "Scene"}>
      <Section header={t("Colors")}>
        <ColorRow
          label={t("Text")}
          color={alert().textColor}
          onChange={alertSetter(props, "textColor")}
        />
        <ColorRow
          label={t("Accent")}
          color={alert().accentColor}
          onChange={alertSetter(props, "accentColor")}
        />
      </Section>
      <Section header={t("Font")}>
        <SliderRow
          label={t("Size")}
          value={alert().fontSize}
          minimum={10}
          maximum={80}
          step={5}
          format={(value) => String(Math.round(value))}
          onChange={(value) =>
            editAlert(props, (draft) => {
              draft.fontSize = Math.round(value);
            })
          }
        />
        <MenuRow
          label={t("Design")}
          items={designs}
          selected={alert().fontDesign}
          onPick={alertSetter(props, "fontDesign")}
        />
        <MenuRow
          label={t("Weight")}
          items={weights}
          selected={alert().fontWeight}
          onPick={alertSetter(props, "fontWeight")}
        />
      </Section>
    </Show>
  );
}

function AlertTextToSpeech(props: AlertProps) {
  const alert = () => props.alert(props.widget)!;
  return (
    <Section header={t("Text to speech")}>
      <ToggleRow
        label={t("Enabled")}
        on={alert().textToSpeechEnabled}
        onToggle={alertSetter(props, "textToSpeechEnabled")}
      />
      <SliderRow
        label={t("Delay")}
        value={alert().textToSpeechDelay}
        minimum={0}
        maximum={5}
        step={0.5}
        format={(value) => value.toFixed(1)}
        onChange={alertSetter(props, "textToSpeechDelay")}
      />
      <PageRow
        stack={props.stack}
        label={t("Voices")}
        render={() => (
          <VoicesPage
            stack={props.stack}
            languages={props.editor.state.options?.appleVoices ?? []}
            voices={props.alert(props.widget)!.textToSpeechLanguageVoices}
            onPick={(language, voice) =>
              editAlert(props, (draft) => {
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
    </Section>
  );
}

function AlertEditor(props: AlertProps & { before?: JSX.Element; simple?: boolean }) {
  return (
    <Show when={props.alert(props.widget)}>
      {(alert) => (
        <>
          <Section>
            <ToggleRow
              label={t("Enabled")}
              on={alert().enabled}
              onToggle={alertSetter(props, "enabled")}
            />
          </Section>
          {props.before}
          <AlertMedia {...props} />
          <AlertPosition {...props} />
          <Show when={!props.simple}>
            <AlertColorsAndFont {...props} />
            <AlertTextToSpeech {...props} />
          </Show>
        </>
      )}
    </Show>
  );
}

function AlertRow(props: WidgetFormProps & { label: string; alert: AlertPath }) {
  return (
    <PageRow
      stack={props.stack}
      label={props.label}
      render={() => <AlertEditor {...props} alert={props.alert} />}
    />
  );
}

const compactCount = (count: number) => {
  try {
    return new Intl.NumberFormat(language, { notation: "compact" }).format(count);
  } catch {
    return String(count);
  }
};

const cheerTitle = (bits: number, comparison: string) => {
  if (comparison === "=") {
    return bits === 1
      ? t("Cheer {count} bit", { count: compactCount(bits) })
      : t("Cheer {count} bits", { count: compactCount(bits) });
  }
  return t("Cheer {count}+ bits", { count: compactCount(bits) });
};

const kicksTitle = (amount: number, comparison: string) =>
  comparison === "="
    ? t("Kicks {count}", { count: compactCount(amount) })
    : t("Kicks {count}+", { count: compactCount(amount) });

const wholeNumber = (text: string) => (/^[+-]?\d+$/.test(text.trim()) ? null : t("Not a number"));

type Threshold = {
  id: string;
  bits?: number;
  amount?: number;
  comparisonOperator: "=" | ">=";
  alert: SettingsAlert;
};

function ThresholdList(props: WidgetFormProps & { kind: "cheerBits" | "kickGifts" }) {
  const listOf = (widget: SettingsWidget): Threshold[] =>
    props.kind === "cheerBits" ? widget.alerts.twitch.cheerBits : widget.alerts.kick.kickGifts;
  const amountOf = (item: Threshold) => (props.kind === "cheerBits" ? item.bits! : item.amount!);
  const title = (item: Threshold) =>
    props.kind === "cheerBits"
      ? cheerTitle(amountOf(item), item.comparisonOperator)
      : kicksTitle(amountOf(item), item.comparisonOperator);
  const open = (id: string) => {
    const item = () => listOf(props.widget).find((candidate) => candidate.id === id);
    const editItem = (change: (item: Threshold) => void) =>
      props.edit((draft) => {
        const target = listOf(draft).find((candidate) => candidate.id === id);
        if (target) {
          change(target);
        }
      });
    props.stack.push({
      title: () => (item() ? title(item()!) : ""),
      render: () => (
        <AlertEditor
          {...props}
          alert={(widget) => listOf(widget).find((candidate) => candidate.id === id)?.alert}
          before={
            <Section>
              <TextRow
                stack={props.stack}
                label={props.kind === "cheerBits" ? t("Bits") : t("Amount")}
                value={String(amountOf(item()!))}
                validate={wholeNumber}
                onSubmit={(text) =>
                  editItem((target) => {
                    if (props.kind === "cheerBits") {
                      target.bits = Number(text);
                    } else {
                      target.amount = Number(text);
                    }
                  })
                }
              />
              <MenuRow
                label={t("Comparison")}
                items={[
                  { id: "=", name: "=" },
                  { id: ">=", name: ">=" },
                ]}
                selected={item()!.comparisonOperator}
                onPick={(value) =>
                  editItem((target) => {
                    target.comparisonOperator = value as "=" | ">=";
                  })
                }
              />
            </Section>
          }
        />
      ),
    });
  };
  return (
    <Section
      footer={
        <FooterLines
          lines={[
            props.kind === "cheerBits"
              ? t("The first item that matches cheered bits will be played.")
              : t("The first item that matches kicks amount will be played."),
            "",
            t("Delete an item with its trash button."),
          ]}
        />
      }
    >
      <ReorderableList
        items={listOf(props.widget)}
        render={(item) => (
          <button
            type="button"
            class="flex min-h-[44px] w-full items-center gap-2 pr-2 pl-3 text-left text-[17px]"
            onClick={() => open(item.id)}
          >
            <span class="min-w-0 flex-1 truncate">{title(item)}</span>
            <Icon name="chevron-right" class="size-[16px] shrink-0 text-phone-border" />
          </button>
        )}
        onMove={(from, to) =>
          props.edit((draft) => {
            moved(listOf(draft), from, to);
          })
        }
        onDelete={(item) =>
          props.edit((draft) => {
            removeWhere(listOf(draft), (candidate) => candidate.id === item.id);
          })
        }
      />
      <ButtonRow
        label={t("Create")}
        onClick={() =>
          props.edit((draft) => {
            if (props.kind === "cheerBits") {
              draft.alerts.twitch.cheerBits.push(defaultCheerBits(newUuid()));
            } else {
              draft.alerts.kick.kickGifts.push(defaultKickGifts(newUuid()));
            }
          })
        }
      />
    </Section>
  );
}

function TwitchPage(props: WidgetFormProps) {
  return (
    <Section>
      <AlertRow {...props} label={t("Follows")} alert={(widget) => widget.alerts.twitch.follows} />
      <AlertRow
        {...props}
        label={t("Subscriptions")}
        alert={(widget) => widget.alerts.twitch.subscriptions}
      />
      <AlertRow {...props} label={t("Raids")} alert={(widget) => widget.alerts.twitch.raids} />
      <PageRow
        stack={props.stack}
        label={t("Cheers")}
        render={() => <ThresholdList {...props} kind="cheerBits" />}
      />
    </Section>
  );
}

function KickPage(props: WidgetFormProps) {
  return (
    <Section>
      <AlertRow
        {...props}
        label={t("Subscriptions")}
        alert={(widget) => widget.alerts.kick.subscriptions}
      />
      <AlertRow
        {...props}
        label={t("Gift subscriptions")}
        alert={(widget) => widget.alerts.kick.giftedSubscriptions}
      />
      <AlertRow {...props} label={t("Hosts")} alert={(widget) => widget.alerts.kick.hosts} />
      <AlertRow {...props} label={t("Rewards")} alert={(widget) => widget.alerts.kick.rewards} />
      <PageRow
        stack={props.stack}
        label={t("Kicks")}
        render={() => <ThresholdList {...props} kind="kickGifts" />}
      />
    </Section>
  );
}

type NamedAlert = { id: string; name?: string; string?: string; alert: SettingsAlert };

const chatBotCommandName = (value: string) => value.toLowerCase().replace(/\s+/g, "");

function NamedAlertList(props: WidgetFormProps & { kind: "commands" | "strings" }) {
  const commands = () => props.kind === "commands";
  const listOf = (widget: SettingsWidget): NamedAlert[] =>
    commands() ? widget.alerts.chatBot.commands : widget.alerts.speechToText.strings;
  const labelOf = (item: NamedAlert) => item.name ?? item.string ?? "";
  const open = (id: string) => {
    const itemOf = (widget: SettingsWidget) =>
      listOf(widget).find((candidate) => candidate.id === id);
    const label = () => {
      const item = itemOf(props.widget);
      return item ? labelOf(item) : "";
    };
    const setLabel = (value: string) =>
      props.edit((draft) => {
        const target = itemOf(draft);
        if (target && commands()) {
          target.name = chatBotCommandName(value);
        } else if (target) {
          target.string = value;
        }
      });
    props.stack.push({
      title: commands() ? t("Command") : t("String"),
      render: () => (
        <AlertEditor
          {...props}
          simple={!commands()}
          alert={(widget) => itemOf(widget)?.alert}
          before={
            <Section
              footer={
                commands()
                  ? t("Trigger with chat message '!moblin alert {name}'", { name: label() })
                  : t("Trigger by saying '{text}'.", { text: label() })
              }
            >
              <TextRow
                stack={props.stack}
                label={commands() ? t("Name") : t("String")}
                value={label()}
                validate={(value) =>
                  isValidNonEmpty(commands() ? chatBotCommandName(value) : value)
                }
                onSubmit={setLabel}
              />
            </Section>
          }
        />
      ),
    });
  };
  const create = () => {
    const [text, setText] = createSignal("");
    const label = () => (commands() ? chatBotCommandName(text()) : text().trim());
    props.stack.push({
      title: commands() ? t("Create command") : t("Create string"),
      render: () => (
        <CreatePage
          fields={[
            {
              header: commands() ? t("Name") : t("String"),
              placeholder: commands() ? "myname" : undefined,
              value: text,
              onInput: setText,
              footer: () =>
                commands()
                  ? t("Trigger with chat message '!moblin alert {name}'", { name: label() })
                  : label() === ""
                    ? null
                    : t("Trigger by saying '{text}'.", { text: label() }),
            },
          ]}
          disabled={label() === ""}
          onCreate={() => {
            props.edit((draft) => {
              const id = newUuid();
              if (commands()) {
                draft.alerts.chatBot.commands.push({
                  id,
                  name: label(),
                  alert: defaultAlert(`${id}:alert`),
                  imageType: "File",
                });
              } else {
                draft.alerts.speechToText.strings.push({
                  id,
                  string: label(),
                  alert: defaultAlert(`${id}:alert`),
                });
              }
            });
            fixAlertMedias(props.editor);
            props.stack.pop();
          }}
        />
      ),
    });
  };
  return (
    <Section
      footer={
        <FooterLines
          lines={[
            commands()
              ? t("Trigger alerts with chat bot commands.")
              : t("Trigger alerts when you say something."),
            "",
            commands()
              ? t("Delete a command with its trash button.")
              : t("Delete a string with its trash button."),
          ]}
        />
      }
    >
      <ReorderableList
        items={listOf(props.widget)}
        render={(item) => (
          <button
            type="button"
            class="flex min-h-[44px] w-full items-center gap-2 pr-2 pl-3 text-left text-[17px]"
            onClick={() => open(item.id)}
          >
            <span class={["min-w-0 flex-1 truncate", { capitalize: commands() }]}>
              {labelOf(item)}
            </span>
            <Icon name="chevron-right" class="size-[16px] shrink-0 text-phone-border" />
          </button>
        )}
        onDelete={(item) =>
          props.edit((draft) => {
            removeWhere(listOf(draft), (candidate) => candidate.id === item.id);
          })
        }
      />
      <ButtonRow label={t("Create")} onClick={create} />
    </Section>
  );
}

const aiConfigured = (ai: SettingsWidget["alerts"]["ai"]) =>
  validUrl(ai.baseUrl) === null && ai.apiKey !== "" && ai.model !== "" && ai.role !== "";

function AiPage(props: WidgetFormProps) {
  const ai = () => props.widget.alerts.ai;
  return (
    <Section header={t("OpenAI compatible service")}>
      <Secret allowed={props.editor.secrets()} label={t("Base URL")}>
        <TextRow
          stack={props.stack}
          label={t("Base URL")}
          value={ai().baseUrl}
          validate={validUrl}
          onSubmit={(value) =>
            props.edit((draft) => {
              draft.alerts.ai.baseUrl = value;
            })
          }
        />
      </Secret>
      <Secret allowed={props.editor.secrets()} label={t("API key")}>
        <TextRow
          stack={props.stack}
          label={t("API key")}
          value={ai().apiKey}
          masked
          onSubmit={(value) =>
            props.edit((draft) => {
              draft.alerts.ai.apiKey = value;
            })
          }
        />
      </Secret>
      <TextRow
        stack={props.stack}
        label={t("Model")}
        value={ai().model}
        onSubmit={(value) =>
          props.edit((draft) => {
            draft.alerts.ai.model = value;
          })
        }
      />
      <TextRow
        stack={props.stack}
        label={t("Personality")}
        value={ai().role}
        multiline
        placeholder={t("You give fast and short answers.")}
        onSubmit={(value) =>
          props.edit((draft) => {
            draft.alerts.ai.role = value;
          })
        }
      />
    </Section>
  );
}

export function AlertsForm(props: WidgetFormProps) {
  const configured = () => aiConfigured(props.widget.alerts.ai);
  return (
    <>
      <Section>
        <PageRow
          stack={props.stack}
          label="Twitch"
          icon="twitch"
          render={() => <TwitchPage {...props} />}
        />
        <PageRow
          stack={props.stack}
          label="Kick"
          icon="kick"
          render={() => <KickPage {...props} />}
        />
        <PageRow
          stack={props.stack}
          label={t("Moblin Cloud")}
          icon="cloud"
          render={() => (
            <Section>
              <AlertRow
                {...props}
                label={t("Message")}
                alert={(widget) => widget.alerts.moblinCloud.tips}
              />
            </Section>
          )}
        />
        <PageRow
          stack={props.stack}
          label={t("Chat bot")}
          render={() => <NamedAlertList {...props} kind="commands" />}
        />
        <PageRow
          stack={props.stack}
          label={t("Speech to text")}
          render={() => <NamedAlertList {...props} kind="strings" />}
        />
      </Section>
      <Section>
        <div class="flex items-center">
          <button
            type="button"
            class="flex min-h-[44px] min-w-0 flex-1 items-center gap-3 px-4 py-2 text-left text-[17px]"
            onClick={() =>
              props.stack.push({ title: t("AI response"), render: () => <AiPage {...props} /> })
            }
          >
            <span class="min-w-0 flex-1 truncate">{t("AI response")}</span>
          </button>
          <div class="pr-1">
            <ToggleRow
              label=""
              on={props.widget.alerts.aiEnabled}
              disabled={!configured()}
              onToggle={setter(props.edit, "alerts", "aiEnabled")}
            />
          </div>
          <Icon name="chevron-right" class="mr-4 size-[16px] shrink-0 text-phone-border" />
        </div>
      </Section>
    </>
  );
}
