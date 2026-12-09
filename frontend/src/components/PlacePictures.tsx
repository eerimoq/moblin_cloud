import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import {
  linkedClips,
  linkedPictures,
  newPictures,
  placePictures,
  type PlaceLink,
  type PlacePicture,
} from "../data/places";
import { t } from "../i18n";

export default function PlacePictures(props: {
  session: string;
  page: string;
  date: string | undefined;
  links: PlaceLink[];
  onAdd: (url: string) => void;
}) {
  const known = new Map<string, PlacePicture[]>();
  const [found, setFound] = createSignal<PlacePicture[]>([]);
  const [failed, setFailed] = createSignal(false);
  const [tries, setTries] = createSignal(0);
  const [broken, setBroken] = createSignal<string[]>([]);

  createEffect(
    () => ({
      date: props.date || undefined,
      clips: linkedClips(props.links).slice(0, 10),
      tries: tries(),
    }),
    ({ date, clips }) => {
      const key = JSON.stringify([date, clips]);
      const kept = known.get(key);
      setFailed(false);
      if (kept || (!date && clips.length === 0)) {
        setFound(kept ?? []);
        return;
      }
      let current = true;
      const timer = setTimeout(() => {
        placePictures(props.session, props.page, date, clips)
          .then((answer) => {
            if (!answer.failed) {
              known.set(key, answer.pictures);
            }
            if (current) {
              setFound(answer.pictures);
              setFailed(answer.failed);
            }
          })
          .catch(() => current && setFailed(true));
      }, 600);
      return () => {
        current = false;
        clearTimeout(timer);
      };
    },
  );

  const pictures = createMemo(() =>
    newPictures([...linkedPictures(props.links), ...found()], props.links)
      .filter((picture) => !broken().includes(picture.url))
      .slice(0, 8),
  );

  return (
    <Show when={pictures().length > 0 || failed()}>
      <div class="flex flex-col gap-2">
        <span class="text-sm text-muted">
          {t(
            "Pictures from your Twitch clips of that day and from the linked YouTube videos and Twitch clips. Click one to add it as a link.",
          )}
        </span>
        <ul class="flex flex-wrap gap-2">
          <For each={pictures()}>
            {(picture) => (
              <li>
                <button
                  type="button"
                  class="block overflow-hidden rounded-xl outline-offset-2 hover:outline-2 hover:outline-leaf disabled:opacity-50"
                  title={picture.title}
                  aria-label={t("Add the picture {title}", { title: picture.title })}
                  disabled={props.links.length >= 10}
                  onClick={() => props.onAdd(picture.url)}
                >
                  <img
                    src={picture.url}
                    alt=""
                    referrerpolicy="no-referrer"
                    onError={() => setBroken([...broken(), picture.url])}
                    class="h-20 w-36 object-cover"
                  />
                </button>
              </li>
            )}
          </For>
        </ul>
        <Show when={failed()}>
          <div class="flex items-center gap-3 text-sm text-muted">
            <span>{t("Twitch did not answer.")}</span>
            <button
              type="button"
              class="font-semibold text-ink underline"
              onClick={() => setTries(tries() + 1)}
            >
              {t("Try again")}
            </button>
          </div>
        </Show>
      </div>
    </Show>
  );
}
