import type { JSX } from "@solidjs/web";
import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import {
  attachment,
  clipLink,
  clipPictures,
  lastDay,
  linkedClips,
  linkedPictures,
  newPictures,
  placeLinksLimit,
  placeClips,
  spotGroups,
  withSpotLinks,
  type PlaceClip,
  type PlaceLink,
  type PlaceSpot,
} from "../data/places";
import { t } from "../i18n";
import { inputClass, labelClass } from "./PageParts";
import PlaceLinksField, { LinkPreview } from "./PlaceLinksField";

const suggestionClass =
  "block overflow-hidden rounded-xl outline-offset-2 hover:outline-2 hover:outline-leaf disabled:opacity-50";

export type ClipAdder = (add: (link: PlaceLink) => void) => JSX.Element;

export default function PlaceMediaFields(props: {
  suggest: boolean;
  session: string;
  page: string;
  date: string | undefined;
  endDate: string | undefined;
  links: PlaceLink[];
  picture: string;
  spots: PlaceSpot[];
  onLinks: (links: PlaceLink[]) => void;
  onPicture: (picture: string) => void;
  children: (clips: ClipAdder) => JSX.Element;
}) {
  const dated = new Map<string, PlaceClip[]>();
  const known = new Map<string, PlaceClip | null>();
  let refused = "";
  const [answers, setAnswers] = createSignal(0);
  const [failed, setFailed] = createSignal(false);
  const [tries, setTries] = createSignal(0);
  const [broken, setBroken] = createSignal<string[]>([]);

  createEffect(
    () => {
      answers();
      const date = props.suggest ? props.date || undefined : undefined;
      const endDate = lastDay(date, props.endDate);
      return {
        date: date && !dated.has(`${date} ${endDate}`) ? date : undefined,
        endDate,
        clips: (props.suggest ? linkedClips(props.links) : [])
          .filter((slug) => !known.has(slug))
          .slice(0, 10),
        tries: tries(),
      };
    },
    ({ date, endDate, clips, tries }) => {
      const key = JSON.stringify([date, endDate, clips, tries]);
      if (key === refused) {
        return;
      }
      if (!date && clips.length === 0) {
        setFailed(false);
        return;
      }
      let current = true;
      const fail = () => {
        refused = key;
        if (current) {
          setFailed(true);
          setAnswers((count) => count + 1);
        }
      };
      const timer = setTimeout(() => {
        placeClips(props.session, props.page, date, endDate, clips)
          .then((answer) => {
            for (const clip of [...answer.linked, ...answer.dated]) {
              known.set(clip.slug, clip);
            }
            if (answer.failed) {
              fail();
              return;
            }
            for (const slug of clips) {
              if (!known.has(slug)) {
                known.set(slug, null);
              }
            }
            if (date) {
              dated.set(`${date} ${endDate}`, answer.dated);
            }
            setFailed(false);
            setAnswers((count) => count + 1);
          })
          .catch(fail);
      }, 600);
      return () => {
        current = false;
        clearTimeout(timer);
      };
    },
  );

  const found = createMemo(() => {
    answers();
    const linked = linkedClips(props.links);
    const ofDate = dated.get(`${props.date} ${lastDay(props.date, props.endDate)}`) ?? [];
    return {
      linked: linked.flatMap((slug) => known.get(slug) ?? []),
      clips: (props.suggest ? ofDate : [])
        .filter((clip) => !linked.includes(clip.slug))
        .slice(0, 8),
      ofDate,
    };
  });

  const pictures = createMemo(() =>
    newPictures(
      props.suggest
        ? [
            ...linkedPictures(props.links),
            ...clipPictures(found().linked),
            ...clipPictures(found().ofDate),
          ]
        : [],
      [{ url: props.picture }],
    )
      .filter((picture) => !broken().includes(picture.url))
      .slice(0, 8),
  );

  const full = () => props.links.length >= placeLinksLimit;

  const clips = (add: (link: PlaceLink) => void) => (
    <Show when={found().clips.length > 0}>
      <div class="flex flex-col gap-2">
        <span class="text-sm text-muted">
          {t("Your Twitch clips of that day. Click one to add it.")}
        </span>
        <ul class="flex flex-wrap gap-2">
          <For each={found().clips}>
            {(clip) => (
              <li>
                <button
                  type="button"
                  class={[suggestionClass, "w-36 bg-ghost text-left"]}
                  title={clip.title}
                  aria-label={t("Add the clip {title}", { title: clip.title })}
                  disabled={full()}
                  onClick={() => add(clipLink(clip))}
                >
                  <Show when={clip.thumbnail && !broken().includes(clip.thumbnail)}>
                    <img
                      src={clip.thumbnail ?? ""}
                      alt=""
                      referrerpolicy="no-referrer"
                      onError={() => setBroken([...broken(), clip.thumbnail ?? ""])}
                      class="h-20 w-36 object-cover"
                    />
                  </Show>
                  <span class="block truncate px-2 py-1 text-sm text-ink">{clip.title}</span>
                </button>
              </li>
            )}
          </For>
        </ul>
      </div>
    </Show>
  );

  return (
    <>
      <label class="flex flex-col gap-2">
        <span class={labelClass}>{t("Picture")}</span>
        <span class="text-sm text-muted">
          {t(
            "An image link ending with .jpg, .png, .webp or .avif, shown on the map and in the list of places.",
          )}
        </span>
        <div class="flex min-w-0 flex-col gap-2 sm:flex-row sm:gap-3">
          <input
            type="url"
            pattern="https://[^?#]+\.([jJ][pP][eE]?[gG]|[pP][nN][gG]|[wW][eE][bB][pP]|[aA][vV][iI][fF])([?#].*)?"
            title={t("A link to an image, starting with https://")}
            maxlength={500}
            value={props.picture}
            onInput={(event) => props.onPicture(event.currentTarget.value)}
            placeholder="https://"
            class={[inputClass, "min-w-0 flex-1"]}
          />
          <div class="flex w-52 max-w-full shrink-0 flex-col justify-center text-center [&_img]:max-h-28 [&_img]:w-auto [&_img]:max-w-full [&_img]:rounded-xl">
            <LinkPreview
              link={
                attachment(props.picture)?.kind === "image" && !/\.gif([?#]|$)/i.test(props.picture)
                  ? props.picture
                  : ""
              }
            />
          </div>
        </div>
      </label>
      <Show when={pictures().length > 0}>
        <div class="flex flex-col gap-2">
          <span class="text-sm text-muted">
            {t("Pictures from your clips and videos. Click one to use it.")}
          </span>
          <ul class="flex flex-wrap gap-2">
            <For each={pictures()}>
              {(picture) => (
                <li>
                  <button
                    type="button"
                    class={suggestionClass}
                    title={picture.title}
                    aria-label={t("Use the picture {title}", { title: picture.title })}
                    onClick={() => props.onPicture(picture.url)}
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
        </div>
      </Show>
      <PlaceLinksField
        links={spotGroups(props.links, props.spots).loose}
        full={full()}
        clips={clips}
        onChange={(links) => props.onLinks(withSpotLinks(props, null, links))}
      />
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
      {props.children(clips)}
    </>
  );
}
