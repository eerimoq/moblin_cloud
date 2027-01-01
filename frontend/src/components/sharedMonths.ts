import { createEffect, createSignal } from "solid-js";
import { placeMonths } from "../data/places";
import type { MonthCount } from "../data/timeline";

export function sharedMonths(search: () => string | null) {
  const [months, setMonths] = createSignal<MonthCount[] | null>(null);
  createEffect(search, (wanted) => {
    if (wanted === null) {
      return;
    }
    let stopped = false;
    const show = (found: MonthCount[] | null) => {
      if (!stopped) {
        setMonths(found);
      }
    };
    placeMonths(wanted).then(show, () => show(null));
    return () => {
      stopped = true;
    };
  });
  return months;
}
