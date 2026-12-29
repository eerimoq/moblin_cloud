import { Show } from "solid-js";
import { PlainRow, ReorderableList, Section, TextRow } from "../sceneEditor/Form";
import type { DisplayFormProps } from "./DisplaySettings";
import { editById, sameId } from "../../data/moblinSettings";
import { removeWhere } from "../../store";
import { t } from "../../i18n";

export function NetworkInterfaceNamesSettings(props: DisplayFormProps) {
  return (
    <Section>
      <Show
        when={props.display.networkInterfaceNames.length > 0}
        fallback={<PlainRow>{t("No known Ethernet network interfaces.")}</PlainRow>}
      >
        <ReorderableList
          items={props.display.networkInterfaceNames}
          render={(networkInterface) => (
            <TextRow
              stack={props.stack}
              label={networkInterface.interfaceName}
              value={networkInterface.name}
              onSubmit={(name) =>
                props.edit((draft) =>
                  editById(draft.networkInterfaceNames, networkInterface.id, (item) => {
                    item.name = name;
                  }),
                )
              }
            />
          )}
          onDelete={(networkInterface) =>
            props.edit((draft) => {
              removeWhere(draft.networkInterfaceNames, (candidate) =>
                sameId(candidate.id, networkInterface.id),
              );
            })
          }
        />
      </Show>
    </Section>
  );
}
