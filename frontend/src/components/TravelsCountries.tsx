import { For } from "solid-js";
import { countryFlag, updatedLately, type Country } from "../data/places";
import { language, t } from "../i18n";
import { travelsDetail } from "./TravelsStreamers";

export default function TravelsCountries(props: {
  countries: Country[];
  updated: boolean;
  onPick: (tag: string) => void;
}) {
  const names = () => new Intl.DisplayNames([language], { type: "region" });

  return (
    <ul class="flex flex-col px-2 pb-8 sm:px-3" aria-label={t("Countries")}>
      <For each={props.countries} keyed={(country) => country.tag}>
        {(country) => (
          <li>
            <button
              type="button"
              class="flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left transition-colors hover:bg-ghost"
              onClick={() => props.onPick(country().tag)}
            >
              <span
                class={[
                  "relative m-1.5 flex size-10 shrink-0 items-center justify-center rounded-full bg-ghost text-2xl",
                  { "place-recent": updatedLately(country().updatedAt) },
                ]}
                aria-hidden="true"
              >
                {countryFlag(country().code)}
              </span>
              <span class="flex min-w-0 flex-col">
                <span class="truncate text-[17px] font-semibold">
                  {names().of(country().code) ?? country().tag}
                </span>
                <span class="truncate text-[15px] text-muted">
                  {travelsDetail(country(), props.updated)}
                </span>
              </span>
            </button>
          </li>
        )}
      </For>
    </ul>
  );
}
