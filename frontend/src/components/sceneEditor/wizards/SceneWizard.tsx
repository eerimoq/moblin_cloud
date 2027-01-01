import { createSignal, Show } from "solid-js";
import { MenuRow, Section } from "../Form";
import { CreateRow, InlineField, Sheet } from "./Sheet";
import type { Editor } from "../store";
import {
  applyVideoSource,
  videoSourceItemId,
  videoSourceMenuItems,
  videoSourceOf,
} from "../videoSources";
import {
  defaultScene,
  makeUniqueName,
  newUuid,
  type SettingsScene,
} from "../../../data/moblinSettings";
import { t } from "../../../i18n";

export function SceneWizard(props: {
  editor: Editor;
  nameOnly?: boolean;
  onCreated?: (scene: SettingsScene) => void;
  onClose: () => void;
}) {
  const editor = props.editor;
  const [scene, setScene] = createSignal(defaultScene(newUuid()));
  const [typed, setName] = createSignal("");
  const name = () => typed().trim();
  const nameError = () =>
    editor.state.scenes.some((candidate) => candidate.name === name())
      ? t("The name '{name}' is already in use.", { name: name() })
      : null;
  const create = () => {
    const created: SettingsScene = { ...scene(), widgets: [] };
    if (props.nameOnly) {
      created.enabled = false;
    }
    created.name =
      name() === ""
        ? makeUniqueName(
            t("My scene"),
            editor.state.scenes.map((candidate) => candidate.name),
          )
        : name();
    editor.addScene(created);
    props.onClose();
    if (props.onCreated) {
      props.onCreated(created);
      return;
    }
    editor.set((state) => {
      state.selection = null;
    });
    editor.selectScene(created.id);
  };
  return (
    <Sheet
      onClose={props.onClose}
      root={() => ({
        title: t("Create scene wizard"),
        render: () => (
          <>
            <InlineField
              header={t("Name")}
              value={typed()}
              placeholder={t("My scene")}
              error={nameError()}
              onInput={setName}
            />
            <Show when={!props.nameOnly}>
              <Section>
                <MenuRow
                  label={t("Video source")}
                  items={videoSourceMenuItems(editor.state.videoSources, scene())}
                  selected={videoSourceItemId(scene())}
                  onPick={(id) => {
                    const source = videoSourceOf(editor.state.videoSources, id);
                    if (source) {
                      const next = { ...scene() };
                      applyVideoSource(next, source);
                      setScene(next);
                    }
                  }}
                />
              </Section>
            </Show>
            <CreateRow disabled={nameError() !== null} onClick={create} />
          </>
        ),
      })}
    />
  );
}
