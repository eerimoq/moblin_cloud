import { For } from "solid-js";
import { countryFlag, dateText, updatedLately, updatedText, type Country } from "../data/places";
import { language, t } from "../i18n";

export default function TravelsCountries(props: {
  countries: Country[];
  updated: boolean;
  onPick: (tag: string) => void;
}) {
  const names = () => new Intl.DisplayNames([language], { type: "region" });
  const count = (country: Country) =>
    country.count === 1 ? t("1 place") : t("{count} places", { count: `${country.count}` });
  const when = (country: Country) =>
    props.updated
      ? t("Updated {time}", { time: updatedText(country.updatedAt, language) })
      : country.date && dateText(country.date, language);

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
                  {[count(country()), when(country())].filter(Boolean).join(" · ")}
                </span>
              </span>
            </button>
          </li>
        )}
      </For>
    </ul>
  );
}
