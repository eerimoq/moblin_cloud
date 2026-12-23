import { onCleanup, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Empty, PanelView, type Remote } from "./MoblinParts";
import {
  createStack,
  pageTitle,
  previousPage,
  topPage,
  type Page,
  type Stack,
} from "./sceneEditor/Stack";
import { t } from "../i18n";

function StackPanel(props: { stack: Stack; root: Page; onBack: () => void }) {
  const top = () => topPage(props.stack, props.root);
  const back = () => {
    const page = previousPage(props.stack, props.root);
    return page
      ? { label: pageTitle(page), onBack: () => props.stack.pop() }
      : { label: t("Settings"), onBack: props.onBack };
  };
  return (
    <PanelView title={pageTitle(top())} back={back()}>
      <Show when={top()} keyed>
        {(page) => page.render()}
      </Show>
    </PanelView>
  );
}

export function SettingsPanel<
  Store extends { flush: () => Promise<void>; dispose: () => void },
>(props: {
  title: string;
  remote: Remote;
  onBack: () => void;
  create: (request: NonNullable<Remote["request"]>) => Store;
  render: (store: Store, stack: Stack) => JSX.Element;
}) {
  const stack = createStack();
  const request = props.remote.request;
  if (!request) {
    return (
      <PanelView title={props.title} back={{ label: t("Settings"), onBack: props.onBack }}>
        <Empty text={t("This Moblin can't be configured remotely.")} />
      </PanelView>
    );
  }
  const store = props.create(request);
  onCleanup(() => {
    void store.flush().finally(() => store.dispose());
  });
  return (
    <StackPanel
      stack={stack}
      root={{ title: props.title, render: () => props.render(store, stack) }}
      onBack={props.onBack}
    />
  );
}
