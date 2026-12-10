import { createSignal, createUniqueId, For, Show } from "solid-js";
import { links } from "../data/links";
import { searchPlaces, type Found } from "../data/places";
import { language, t, tRich } from "../i18n";
import Icon from "./Icon";
import { ghostButtonClass, inputClass, labelClass } from "./PageParts";

export default function PlaceSearch(props: { onPick: (place: Found) => void }) {
  const inputId = createUniqueId();
  const [query, setQuery] = createSignal("");
  const [found, setFound] = createSignal<Found[] | "failed" | null>(null);
  const [searching, setSearching] = createSignal(false);

  const search = async () => {
    const text = query().trim();
    if (text === "" || searching()) {
      return;
    }
    setSearching(true);
    setFound(null);
    try {
      setFound(await searchPlaces(text, language));
    } catch {
      setFound("failed");
    } finally {
      setSearching(false);
    }
  };

  return (
    <form
      class="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void search();
      }}
    >
      <label for={inputId} class={labelClass}>
        {t("Search for a place")}
      </label>
      <div class="flex gap-3">
        <input
          id={inputId}
          type="search"
          value={query()}
          onInput={(event) => setQuery(event.currentTarget.value)}
          placeholder={t("A city, an address or a landmark")}
          autocomplete="off"
          maxlength={200}
          class={inputClass}
        />
        <button type="submit" class={ghostButtonClass} disabled={searching()}>
          <Icon name="search" class="size-5" />
          <span aria-live="polite">{searching() ? t("Searching…") : t("Search")}</span>
        </button>
      </div>
      <Show when={found()}>
        {(answer) => (
          <Show
            when={answer() !== "failed" && (answer() as Found[])}
            fallback={
              <p class="text-[15px] text-muted">
                {t("The search is unavailable right now. Click the map instead.")}
              </p>
            }
          >
            {(list) => (
              <Show
                when={list().length > 0}
                fallback={<p class="text-[15px] text-muted">{t("No places found.")}</p>}
              >
                <ul class="flex flex-col overflow-hidden rounded-2xl border-[1.5px] border-line bg-well">
                  <For each={list()}>
                    {(place) => (
                      <li>
                        <button
                          type="button"
                          class="flex w-full flex-col px-4 py-2.5 text-left hover:bg-ghost"
                          onClick={() => {
                            setQuery("");
                            setFound(null);
                            props.onPick(place);
                          }}
                        >
                          <span class="font-semibold">{place.name}</span>
                          <span class="truncate text-[15px] text-muted">{place.detail}</span>
                        </button>
                      </li>
                    )}
                  </For>
                </ul>
                <p class="text-sm text-muted">
                  {tRich("Search results from {link}.", {
                    link: (
                      <a
                        href={links.osmCopyright}
                        target="_blank"
                        rel="noopener"
                        class="underline hover:text-ink"
                      >
                        © OpenStreetMap
                      </a>
                    ),
                  })}
                </p>
              </Show>
            )}
          </Show>
        )}
      </Show>
    </form>
  );
}
