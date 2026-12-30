import { CheckRow, Section } from "../../Form";
import { type WidgetFormProps } from "./shared";
import { sameId } from "../../../../data/moblinSettings";
import { t } from "../../../../i18n";

export function SceneForm(props: WidgetFormProps) {
  const choices = () => [{ id: null, name: t("-- None --") }, ...props.editor.state.scenes];
  const selected = (id: string | null) =>
    id === props.widget.scene.sceneId || sameId(id, props.widget.scene.sceneId);
  return (
    <Section header={t("Scene")}>
      {choices().map((choice) => (
        <CheckRow
          label={choice.name}
          checked={selected(choice.id)}
          onClick={() =>
            props.edit((draft) => {
              draft.scene.sceneId = choice.id;
            })
          }
        />
      ))}
    </Section>
  );
}
