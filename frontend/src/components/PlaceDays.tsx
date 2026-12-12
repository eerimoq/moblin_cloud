import { For, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import type { When } from "../data/places";
import { t } from "../i18n";
import Icon from "./Icon";

export default function PlaceDays(props: {
  when: When;
  planned: boolean;
  onPick: (when: When) => void;
  children?: JSX.Element;
}) {
  const kinds = (): { kind: When["kind"]; name: string }[] => [
    { kind: "visited", name: t("Visited") },
    ...(props.planned || props.when.kind === "planned"
      ? [{ kind: "planned" as const, name: t("Planned") }]
      : []),
    { kind: "all", name: t("All") },
    { kind: "dates", name: t("Dates") },
  ];
  const from = () => (props.when.kind === "dates" ? props.when.from : undefined);
  const to = () => (props.when.kind === "dates" ? props.when.to : undefined);
  const day = (name: string, value: () => string | undefined, pick: (day: string) => void) => (
    <label class="flex min-w-48 flex-1 flex-col gap-1 text-[15px] font-semibold text-muted">
      {name}
      <input
        type="date"
        value={value() ?? ""}
        min="1900-01-01"
        max="9999-12-31"
        class="h-10 w-full min-w-0 appearance-none rounded-xl border-[1.5px] border-line bg-well px-3 text-left text-base font-normal text-ink focus:border-leaf focus:outline-none"
        onChange={(event) => pick(event.currentTarget.value)}
      />
    </label>
  );

  return (
    <div class="flex flex-col gap-2">
      <div class="flex max-w-full flex-wrap items-center justify-end gap-2">
        {props.children}
        <div class="relative w-fit max-w-full">
          <select
            aria-label={t("Dates")}
            value={props.when.kind}
            class="h-10 max-w-full cursor-pointer appearance-none rounded-full border-[1.5px] border-line bg-well pr-10 pl-4 [field-sizing:content] text-base text-ink focus:border-leaf focus:outline-none"
            onChange={(event) => props.onPick({ kind: event.currentTarget.value as When["kind"] })}
          >
            <For each={kinds()} keyed={(entry) => entry.kind}>
              {(entry) => <option value={entry().kind}>{entry().name}</option>}
            </For>
          </select>
          <Icon
            name="chevron-down"
            class="pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2 text-muted"
          />
        </div>
      </div>
      <Show when={props.when.kind === "dates"}>
        <div class="flex flex-wrap gap-2">
          {day(t("From"), from, (picked) =>
            props.onPick({ kind: "dates", from: picked || undefined, to: to() }),
          )}
          {day(t("To"), to, (picked) =>
            props.onPick({ kind: "dates", from: from(), to: picked || undefined }),
          )}
        </div>
      </Show>
    </div>
  );
}
