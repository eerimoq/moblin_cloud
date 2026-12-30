import { Show } from "solid-js";
import {
  MenuRow,
  NumberRow,
  PickerRow,
  Section,
  SliderRow,
  TextRow,
  ToggleRow,
  setter,
} from "../../Form";
import { EffectsSection } from "./effects";
import { PhoneFileSection, validUrl, type WidgetFormProps } from "./shared";
import { sameId, type BrowserMode, type BrowserSource } from "../../../../data/moblinSettings";
import { browserMatchSceneSizeLayout } from "../../../../data/widgetOutlines";
import { t } from "../../../../i18n";

export const browserSources = (): { id: BrowserSource; name: string }[] => [
  { id: "URL", name: t("URL") },
  { id: "Files", name: t("Files") },
  { id: "HTML", name: "HTML" },
];

export function BrowserFilesSection(props: { fileName: string }) {
  return (
    <PhoneFileSection
      header={t("Website")}
      name={props.fileName}
      placeholder={t("Select website")}
      footers={[
        t("A single HTML file, or a zip file with an index.html at its root."),
        t("Pick the website on the phone."),
      ]}
    />
  );
}

export function BrowserForm(props: WidgetFormProps) {
  const browser = () => props.widget.browser;
  const modes: { id: BrowserMode; name: string }[] = [
    { id: "periodicAudioAndVideo", name: t("Periodic, audio and video") },
    { id: "audioAndVideoOnly", name: t("Audio and video only") },
    { id: "audioOnly", name: t("Audio only") },
  ];
  const matchSceneSizeChanged = (on: boolean) => {
    props.edit((draft) => {
      draft.browser.matchSceneSize = on;
    });
    if (!on) {
      return;
    }
    const canvas = props.editor.state.options?.canvasSize ?? { width: 1920, height: 1080 };
    const size = { width: browser().width, height: browser().height };
    const widgetId = props.widget.id;
    for (const scene of props.editor.state.scenes) {
      if (scene.widgets.some((sceneWidget) => sameId(sceneWidget.widgetId, widgetId))) {
        props.editor.editScene(scene.id, (draft) => {
          for (const sceneWidget of draft.widgets) {
            if (sameId(sceneWidget.widgetId, widgetId)) {
              Object.assign(sceneWidget, browserMatchSceneSizeLayout(sceneWidget, size, canvas));
            }
          }
        });
      }
    }
  };
  return (
    <>
      <Section>
        <MenuRow
          label={t("Source")}
          items={browserSources()}
          selected={browser().source}
          onPick={setter(props.edit, "browser", "source")}
        />
        <Show when={browser().source === "URL"}>
          <TextRow
            stack={props.stack}
            label={t("URL")}
            value={browser().url}
            validate={validUrl}
            onSubmit={setter(props.edit, "browser", "url")}
          />
        </Show>
        <Show when={browser().source === "HTML"}>
          <TextRow
            stack={props.stack}
            label="HTML"
            value={browser().html}
            placeholder="<html></html>"
            multiline
            footers={[
              t("For example:"),
              "",
              "<html>",
              "  <body>",
              "    <h1>Hello!</h1>",
              "  </body>",
              "</html>",
            ]}
            onSubmit={setter(props.edit, "browser", "html")}
          />
        </Show>
      </Section>
      <Show when={browser().source === "Files"}>
        <BrowserFilesSection fileName={browser().fileName} />
      </Show>
      <Section
        footer={t(
          'When "Match size in scene" is enabled, the webpage is rendered in the width and height the widget has in each scene, without scaling.',
        )}
      >
        <TextRow
          stack={props.stack}
          label={t("Style sheet")}
          value={browser().styleSheet}
          placeholder="body {}"
          multiline
          footers={[
            t("For example:"),
            "",
            "body {background-color: powderblue;}",
            "h1 {color: blue;}",
            "p {color: red;}",
          ]}
          onSubmit={setter(props.edit, "browser", "styleSheet")}
        />
        <ToggleRow
          label={t("Match size in scene")}
          on={browser().matchSceneSize}
          onToggle={matchSceneSizeChanged}
        />
        <Show when={!browser().matchSceneSize}>
          <NumberRow
            stack={props.stack}
            label={t("Width")}
            value={browser().width}
            minimum={1}
            maximum={3999}
            integer
            onSubmit={setter(props.edit, "browser", "width")}
          />
          <NumberRow
            stack={props.stack}
            label={t("Height")}
            value={browser().height}
            minimum={1}
            maximum={3999}
            integer
            onSubmit={setter(props.edit, "browser", "height")}
          />
        </Show>
      </Section>
      <Section
        footer={
          browser().localOnly
            ? t(
                "Tap the Interactive browser widgets quick button on the phone to hide and show browsers.",
              )
            : undefined
        }
      >
        <ToggleRow
          label={t("Local only")}
          on={browser().localOnly}
          onToggle={setter(props.edit, "browser", "localOnly")}
        />
      </Section>
      <Show when={!browser().localOnly}>
        <Section
          footer={
            <span class="flex flex-col">
              <span>
                {t(
                  'When "Audio and video only" mode is selected, images, text, GIFs etc. will only be shown when a video (.mp4/.mov) is playing, reducing overall energy consumption.',
                )}
              </span>
              <span>&nbsp;</span>
              <span>
                {t(
                  'When "Audio only" mode is selected, no video will be rendered at all. Only audio will play.',
                )}
              </span>
            </span>
          }
        >
          <PickerRow
            stack={props.stack}
            label={t("Mode")}
            items={modes}
            selected={browser().mode}
            onPick={setter(props.edit, "browser", "mode")}
          />
          <Show when={browser().mode === "periodicAudioAndVideo"}>
            <SliderRow
              label={t("Base FPS")}
              value={browser().fps}
              minimum={1}
              maximum={15}
              step={1}
              format={(value) => value.toFixed(1)}
              onChange={setter(props.edit, "browser", "fps")}
            />
          </Show>
        </Section>
      </Show>
      <Section
        footer={t(
          "Give the webpage access to various data in Moblin, for example chat messages and your location.",
        )}
      >
        <ToggleRow
          label={t("Moblin access")}
          on={browser().moblinAccess}
          onToggle={setter(props.edit, "browser", "moblinAccess")}
        />
        <Show when={browser().moblinAccess}>
          <ToggleRow
            label={t("Speech to text")}
            on={browser().speechToText}
            onToggle={setter(props.edit, "browser", "speechToText")}
          />
        </Show>
      </Section>
      <EffectsSection {...props} />
    </>
  );
}
