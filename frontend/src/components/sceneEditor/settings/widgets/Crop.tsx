import { MenuRow, NumberRow, Section, setter } from "../../Form";
import { type WidgetFormProps } from "./shared";
import { sameId } from "../../../../data/moblinSettings";
import { t } from "../../../../i18n";

export function CropForm(props: WidgetFormProps) {
  const crop = () => props.widget.crop;
  const browsers = () => props.editor.state.widgets.filter((widget) => widget.type === "Browser");
  const exists = () => browsers().some((widget) => sameId(widget.id, crop().sourceWidgetId));
  return (
    <Section>
      <MenuRow
        label={t("Source widget")}
        items={[
          ...(exists() ? [] : [{ id: "", name: "" }]),
          ...browsers().map((widget) => ({ id: widget.id, name: widget.name })),
        ]}
        selected={exists() ? crop().sourceWidgetId : ""}
        onPick={(id) =>
          props.edit((draft) => {
            if (id !== "") {
              draft.crop.sourceWidgetId = id;
            }
          })
        }
      />
      <NumberRow
        stack={props.stack}
        label={t("X")}
        value={crop().x}
        minimum={0}
        integer
        onSubmit={setter(props.edit, "crop", "x")}
      />
      <NumberRow
        stack={props.stack}
        label={t("Y")}
        value={crop().y}
        minimum={0}
        integer
        onSubmit={setter(props.edit, "crop", "y")}
      />
      <NumberRow
        stack={props.stack}
        label={t("Width")}
        value={crop().width}
        minimum={1}
        integer
        onSubmit={setter(props.edit, "crop", "width")}
      />
      <NumberRow
        stack={props.stack}
        label={t("Height")}
        value={crop().height}
        minimum={1}
        integer
        onSubmit={setter(props.edit, "crop", "height")}
      />
    </Section>
  );
}
