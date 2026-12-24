import type { JSX } from "@solidjs/web";
import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import {
  autoPictures,
  clipLink,
  clipPictures,
  kickClipsWithoutThumbnail,
  kickThumbnail,
  lastDay,
  linkedClips,
  linkedPictures,
  linkPicture,
  newPictures,
  placeLinksLimit,
  placeClips,
  spotGroups,
  withKickThumbnails,
  withSpotLinks,
  type PlaceClip,
  type PlaceLink,
  type PlaceSpot,
  type PicturedPlace,
} from "../data/places";
import { t } from "../i18n";
import Icon from "./Icon";
import Modal from "./Modal";
import { buttonClass, ghostButtonClass, inputClass, labelClass } from "./PageParts";
import PlaceLinksField from "./PlaceLinksField";

const suggestionClass =
  "block overflow-hidden rounded-xl outline-offset-2 hover:outline-2 hover:outline-leaf disabled:opacity-50";

export type ClipAdder = (add: (link: PlaceLink) => void) => JSX.Element;

export type PictureChooser = (
  picture: () => string,
  onPicture: (picture: string) => void,
  spot: boolean,
) => JSX.Element;

type Choosing = { picture: string; spot: boolean; use: (picture: string) => void };

export default function PlaceMediaFields(props: {
  suggest: boolean;
  session: string;
  page: string;
  date: string | undefined;
  endDate: string | undefined;
  links: PlaceLink[];
  picture: string;
  autoPicture: string | null | undefined;
  passedLinks: string[] | undefined;
  spots: PlaceSpot[];
  onLinks: (links: PlaceLink[]) => void;
  onPicture: (picture: string) => void;
  onAutoPictures: (pictures: Pick<PicturedPlace, "picture" | "autoPicture" | "spots">) => void;
  children: (clips: ClipAdder, picture: PictureChooser) => JSX.Element;
}) {
  const dated = new Map<string, PlaceClip[]>();
  const known = new Map<string, PlaceClip | null>();
  let refused = "";
  const [answers, setAnswers] = createSignal(0);
  const [failed, setFailed] = createSignal(false);
  const [tries, setTries] = createSignal(0);
  const [broken, setBroken] = createSignal<string[]>([]);
  const [choosing, setChoosing] = createSignal<Choosing | null>(null);
  const [typed, setTyped] = createSignal("");
  let dialog: HTMLDialogElement | undefined;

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

  const kickThumbnails = new Map<string, string | null>();
  const [kickAnswers, setKickAnswers] = createSignal(0);

  createEffect(
    (): PlaceLink[] => {
      kickAnswers();
      return props.suggest ? props.links : [];
    },
    (links) => {
      const filled = withKickThumbnails(links, kickThumbnails);
      if (filled !== links) {
        props.onLinks(filled);
        return;
      }
      const clips = kickClipsWithoutThumbnail(links).filter((clip) => !kickThumbnails.has(clip));
      if (clips.length === 0) {
        return;
      }
      const timer = setTimeout(() => {
        for (const clip of clips) {
          kickThumbnails.set(clip, null);
          kickThumbnail(props.session, props.page, clip)
            .then(({ thumbnail }) => {
              if (thumbnail) {
                kickThumbnails.set(clip, thumbnail);
                setKickAnswers((count) => count + 1);
              }
            })
            .catch(() => {});
        }
      }, 600);
      return () => clearTimeout(timer);
    },
  );

  createEffect(
    () => {
      answers();
      const unusable = broken();
      if (!props.suggest) {
        return null;
      }
      return autoPictures(
        {
          links: props.links,
          spots: props.spots,
          picture: props.picture,
          autoPicture: props.autoPicture,
          passedLinks: props.passedLinks,
        },
        (link) => {
          const picture = linkPicture(link, (slug) => known.get(slug)?.thumbnail);
          return picture !== null && unusable.includes(picture) ? null : picture;
        },
      );
    },
    (pictures) => {
      if (pictures) {
        props.onAutoPictures(pictures);
      }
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
      [{ url: choosing()?.picture ?? "" }],
    )
      .filter((picture) => !broken().includes(picture.url))
      .slice(0, 8),
  );

  const typedPicture = () =>
    /^https:\/\/[^?#]+\.(jpe?g|png|webp|avif)([?#].*)?$/i.test(typed().trim());

  const choose = (choosing: Choosing) => {
    setTyped("");
    setChoosing(choosing);
    dialog?.showModal();
  };

  const use = (picture: string) => {
    choosing()?.use(picture);
    dialog?.close();
  };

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
                  class={[suggestionClass, "w-36 border border-ghost-line bg-ghost text-left"]}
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

  const picture: PictureChooser = (current, onPicture, spot) => {
    const change = () => choose({ picture: current(), spot, use: onPicture });
    return (
      <div class="flex flex-col gap-2">
        <span class={labelClass}>{t("Picture")}</span>
        <Show
          when={current().trim()}
          fallback={
            <button type="button" class={`w-fit ${ghostButtonClass}`} onClick={change}>
              {t("Choose picture")}
            </button>
          }
        >
          {(shown) => (
            <div class="relative w-fit max-w-full">
              <button
                type="button"
                class="block overflow-hidden rounded-2xl border border-line bg-well outline-offset-2 hover:outline-2 hover:outline-leaf"
                title={t("Change picture")}
                aria-label={t("Change picture")}
                onClick={change}
              >
                <img
                  src={shown()}
                  alt=""
                  referrerpolicy="no-referrer"
                  onError={() => setBroken([...broken(), shown()])}
                  class="max-h-40 max-w-full"
                />
              </button>
              <button
                type="button"
                class="absolute top-2 right-2 flex size-9 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80"
                title={t("Remove picture")}
                aria-label={t("Remove picture")}
                onClick={() => onPicture("")}
              >
                <Icon name="close" class="size-5" />
              </button>
            </div>
          )}
        </Show>
      </div>
    );
  };

  return (
    <>
      {picture(
        () => props.picture,
        (picture) => props.onPicture(picture),
        false,
      )}
      <Modal
        ref={(element) => (dialog = element)}
        class="max-w-2xl p-5 sm:p-8"
        onClose={() => setChoosing(null)}
      >
        <div class="flex flex-col gap-4">
          <h3 class="text-lg font-bold">{t("Picture")}</h3>
          <span class="text-sm text-muted">
            {choosing()?.spot
              ? t(
                  "An image link ending with .jpg, .png, .webp or .avif, shown over the spot's pin on the map and with the spot when the place is opened.",
                )
              : t(
                  "An image link ending with .jpg, .png, .webp or .avif, shown on the map and in the list of places.",
                )}
          </span>
          <input
            type="url"
            maxlength={500}
            value={typed()}
            onInput={(event) => setTyped(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                if (typedPicture()) {
                  use(typed().trim());
                }
              }
            }}
            placeholder="https://"
            aria-label={t("A link to an image, starting with https://")}
            class={inputClass}
          />
          <Show when={choosing() && pictures().length > 0}>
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
                        onClick={() => use(picture.url)}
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
          <div class="flex flex-wrap justify-end gap-3">
            <button type="button" class={ghostButtonClass} onClick={() => dialog?.close()}>
              {t("Cancel")}
            </button>
            <button
              type="button"
              class={buttonClass}
              disabled={!typedPicture()}
              onClick={() => use(typed().trim())}
            >
              {t("Use this picture")}
            </button>
          </div>
        </div>
      </Modal>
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
      {props.children(clips, picture)}
    </>
  );
}
