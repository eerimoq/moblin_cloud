import { For, Show } from "solid-js";
import {
  ButtonRow,
  ColorRow,
  MenuRow,
  PageRow,
  Section,
  ToggleLink,
  ToggleRow,
  setter,
} from "../sceneEditor/Form";
import type { DisplayFormProps } from "./DisplaySettings";
import { editById, sameId } from "../../data/moblinSettings";
import {
  controlBarPages,
  defaultQuickButtonColor,
  quickButtonIsOn,
  quickButtonName,
  quickButtonsOnPage,
  type QuickButton,
} from "../../data/moblinDisplaySettings";
import { t } from "../../i18n";

const pages = Array.from({ length: controlBarPages }, (_, index) => index + 1);

const pageItems = pages.map((page) => ({ id: String(page), name: String(page) }));

const canToggle = (props: DisplayFormProps, button: QuickButton) =>
  !(button.enabled && quickButtonIsOn(button.type, props.remote.state));

function QuickButtonPage(props: DisplayFormProps & { id: string }) {
  const button = () => props.display.buttons.find((button) => sameId(button.id, props.id));
  const edit = (change: (button: QuickButton) => void) =>
    props.edit((draft) => editById(draft.buttons, props.id, change));
  return (
    <Show when={button()}>
      {(button) => (
        <>
          <Section header={t("Layout")}>
            <MenuRow
              label={t("Page")}
              items={pageItems}
              selected={String(button().page)}
              onPick={(page) =>
                edit((draft) => {
                  draft.page = Number(page);
                })
              }
            />
          </Section>
          <Section header={t("Color")}>
            <ColorRow
              label={t("Background")}
              color={button().backgroundColor}
              onChange={setter(edit, "backgroundColor")}
            />
            <ButtonRow
              label={t("Reset")}
              onClick={() =>
                edit((draft) => {
                  draft.backgroundColor = defaultQuickButtonColor();
                })
              }
            />
          </Section>
          <Section>
            <ToggleRow
              label={t("Enabled")}
              on={button().enabled}
              disabled={!canToggle(props, button())}
              onToggle={setter(edit, "enabled")}
            />
          </Section>
        </>
      )}
    </Show>
  );
}

export function QuickButtonsSettings(props: DisplayFormProps) {
  const quickButtons = (
    label: string,
    field: keyof DisplayFormProps["display"]["quickButtons"],
  ) => (
    <ToggleRow
      label={label}
      on={props.display.quickButtons[field]}
      onToggle={setter(props.edit, "quickButtons", field)}
    />
  );
  return (
    <>
      <Section header={t("Appearance")} footer={t("Names are not shown in portrait mode.")}>
        {quickButtons(t("Scroll"), "enableScroll")}
        {quickButtons(t("Two columns"), "twoColumns")}
        {quickButtons(t("Big buttons"), "bigButtons")}
        {quickButtons(t("Show name"), "showName")}
      </Section>
      <For each={pages}>
        {(page) => (
          <Show when={quickButtonsOnPage(props.display.buttons, page).length > 0}>
            <Section header={t("Page {page}", { page })}>
              <For each={quickButtonsOnPage(props.display.buttons, page)}>
                {(button) => (
                  <Show when={canToggle(props, button)} fallback={link(props, button)}>
                    <ToggleLink
                      label={quickButtonName(button.type)}
                      on={button.enabled}
                      onToggle={(enabled) =>
                        props.edit((draft) =>
                          editById(draft.buttons, button.id, (item) => {
                            item.enabled = enabled;
                          }),
                        )
                      }
                    >
                      {link(props, button)}
                    </ToggleLink>
                  </Show>
                )}
              </For>
            </Section>
          </Show>
        )}
      </For>
    </>
  );
}

const link = (props: DisplayFormProps, button: QuickButton) => (
  <PageRow
    stack={props.stack}
    label={quickButtonName(button.type)}
    title={t("{name} quick button", { name: quickButtonName(button.type) })}
    render={() => <QuickButtonPage {...props} id={button.id} />}
  />
);
