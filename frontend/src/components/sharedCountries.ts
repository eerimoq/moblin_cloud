import { createEffect, createSignal } from "solid-js";
import { placeCountries } from "../data/places";

export function sharedCountries(search: () => string | null) {
  const [countries, setCountries] = createSignal<string[] | null>(null);
  let loaded: string | null = null;
  createEffect(search, (wanted) => {
    if (wanted === null || wanted === loaded) {
      return;
    }
    let stopped = false;
    let timer: number | undefined;
    const ask = (wait: number) => {
      placeCountries(wanted)
        .then((found) => {
          if (!stopped) {
            loaded = wanted;
            setCountries(found);
          }
        })
        .catch(() => {
          if (!stopped) {
            timer = window.setTimeout(() => ask(Math.min(wait * 2, 60000)), wait);
          }
        });
    };
    ask(2000);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  });
  return countries;
}
