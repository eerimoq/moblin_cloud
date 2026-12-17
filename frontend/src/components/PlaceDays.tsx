import { For, Show } from "solid-js";
import type { When } from "../data/places";
import { t } from "../i18n";
import Icon from "./Icon";

export function PlaceDaysPicker(props: {
  when: When;
  planned: boolean;
  onPick: (when: When) => void;
}) {
  const kinds = (): { kind: When["kind"]; name: string }[] => [
    { kind: "visited", name: t("Visited") },
    ...(props.planned || props.when.kind === "planned"
      ? [{ kind: "planned" as const, name: t("Planned") }]
      : []),
    { kind: "all", name: t("All") },
    { kind: "dates", name: t("Dates") },
  ];

  return (
    <div
      title={t("Dates")}
      data-changed={props.when.kind === "visited" ? undefined : ""}
      class="relative shrink-0 rounded-full text-muted transition-colors hover:text-ink @max-[30rem]:size-[39px] @max-[30rem]:overflow-hidden @max-[30rem]:border @max-[30rem]:border-line @max-[30rem]:has-focus-visible:border-leaf @max-[30rem]:data-changed:border-leaf @max-[30rem]:data-changed:bg-ghost @max-[30rem]:data-changed:text-ink"
    >
      <Icon
        name="calendar"
        class="pointer-events-none absolute inset-0 m-auto size-4 @min-[30rem]:hidden"
      />
      <select
        aria-label={t("Dates")}
        value={props.when.kind}
        class="cursor-pointer appearance-none rounded-full px-4 text-base @max-[30rem]:absolute @max-[30rem]:top-0 @max-[30rem]:left-0 @max-[30rem]:h-full @max-[30rem]:min-w-full @max-[30rem]:opacity-0 @min-[30rem]:h-[39px] @min-[30rem]:border @min-[30rem]:border-line @min-[30rem]:bg-well @min-[30rem]:pr-10 @min-[30rem]:[field-sizing:content] @min-[30rem]:text-ink @min-[30rem]:focus:border-leaf @min-[30rem]:focus:outline-none"
        onChange={(event) => props.onPick({ kind: event.currentTarget.value as When["kind"] })}
      >
        <For each={kinds()} keyed={(entry) => entry.kind}>
          {(entry) => <option value={entry().kind}>{entry().name}</option>}
        </For>
      </select>
      <Icon
        name="chevron-down"
        class="pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2 @max-[30rem]:hidden"
      />
    </div>
  );
}

export function PlaceDayFields(props: { when: When; onPick: (when: When) => void }) {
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
        class="h-10 w-full min-w-0 appearance-none rounded-xl border border-line bg-well px-3 text-left text-base font-normal text-ink focus:border-leaf focus:outline-none"
        onChange={(event) => pick(event.currentTarget.value)}
      />
    </label>
  );

  return (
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
  );
}
