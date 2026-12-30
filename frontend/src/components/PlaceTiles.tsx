import {
  createEffect,
  createSignal,
  createStore,
  For,
  onCleanup,
  onSettled,
  Show,
  untrack,
} from "solid-js";
import { accentAttributes } from "../data/remoteControl";
import { t } from "../i18n";
import { Avatar } from "./HeaderPickers";
import Icon, { type IconName } from "./Icon";

const [shapes, setShapes] = createStore<Record<string, number>>({});

export const pictureShape = (link: string): number | undefined => shapes[link];

const learnPicture = (link: string, image: HTMLImageElement) => {
  const loaded = image.naturalWidth / image.naturalHeight;
  setShapes((known) => {
    known[link] = loaded;
  });
};

const readied = new Map<string, { image: HTMLImageElement; ready: Promise<void> }>();

const readyPicture = (link: string) => {
  let known = readied.get(link);
  if (!known) {
    const image = new Image();
    image.referrerPolicy = "no-referrer";
    const ready = new Promise<void>((resolve) => {
      image.onload = () => {
        learnPicture(link, image);
        resolve();
      };
      image.onerror = () => resolve();
    });
    image.src = link;
    known = { image, ready };
  }
  readied.delete(link);
  readied.set(link, known);
  for (const old of [...readied.keys()].slice(0, -12)) {
    readied.delete(old);
  }
  return known.ready;
};

export const readyPictures = (places: { picture: string | null }[]) =>
  Promise.race([
    Promise.all(
      places.slice(0, 6).flatMap(({ picture }) => (picture ? readyPicture(picture) : [])),
    ),
    new Promise((resolve) => setTimeout(resolve, 3000)),
  ]);

export function IconSwitch<T extends string>(props: {
  options: { kind: T; name: string; icon: IconName }[];
  picked: T;
  titled?: boolean;
  onPick: (kind: T) => void;
}) {
  return (
    <div class="flex w-fit shrink-0 rounded-full border border-line p-0.5">
      <For each={props.options} keyed={(option) => option.kind}>
        {(option) => (
          <button
            type="button"
            title={props.titled ? option().name : undefined}
            aria-label={option().name}
            aria-pressed={props.picked === option().kind ? "true" : "false"}
            class="flex size-8 items-center justify-center rounded-full text-muted transition-colors hover:text-ink aria-pressed:bg-ghost aria-pressed:text-ink"
            onClick={() => props.onPick(option().kind)}
          >
            <Icon name={option().icon} class="size-4" />
          </button>
        )}
      </For>
    </div>
  );
}

export type ListedPlace = {
  id: string;
  name: string;
  detail?: string;
  streamer?: ListedStreamer;
  picture: string | null;
  accent?: string | null;
  live?: boolean;
};

export function LiveBadge() {
  return (
    <span class="shrink-0 rounded-md bg-live px-1.5 py-0.5 text-[11px] leading-none font-bold tracking-[0.06em] text-white uppercase">
      {t("Live")}
    </span>
  );
}

type ListedStreamer = { name: string; avatar: string | null; verified?: boolean };

export function PlaceList<T extends ListedPlace>(props: {
  places: T[];
  onSelect: (place: T) => void;
  onAim?: (place: T) => void;
  wide?: boolean;
  readied?: boolean;
}) {
  let list!: HTMLUListElement;
  const [first, setFirst] = createSignal(0);
  const [last, setLast] = createSignal(30);
  const [height, setHeight] = createSignal(0);
  const columns = () => (props.wide ? 1 : 2);
  const rows = () => Math.ceil(props.places.length / columns());
  const whole = () => props.places.length <= 60;
  const start = () => (whole() ? 0 : Math.min(first(), Math.max(0, rows() - 5)));
  const end = () => (whole() ? rows() : Math.min(last(), rows()));

  const update = () => {
    if (whole()) {
      return;
    }
    const across = columns();
    const built = Math.ceil(list.children.length / across);
    if (built < 2 || list.offsetWidth === 0) {
      return;
    }
    const top = list.children[0].getBoundingClientRect().top;
    const row =
      (list.children[(built - 1) * across].getBoundingClientRect().top - top) / (built - 1);
    const above = -list.getBoundingClientRect().top;
    setHeight(row);
    setFirst(Math.max(0, Math.floor((above - 1000) / row / 5) * 5));
    setLast(Math.max(5, Math.ceil((above + innerHeight + 1000) / row / 5) * 5));
  };

  onSettled(() => {
    const observer = new ResizeObserver(update);
    observer.observe(list);
    document.addEventListener("scroll", update, { capture: true, passive: true });
    addEventListener("resize", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("scroll", update, { capture: true });
      removeEventListener("resize", update);
    };
  });

  const built = () => props.places.slice(start() * columns(), end() * columns());

  const tile = (place: () => T, readied = false) => (
    <PlaceTile
      name={place().name}
      detail={place().detail}
      streamer={place().streamer}
      picture={place().picture}
      accent={place().accent}
      live={place().live}
      readied={readied}
      onAim={() => props.onAim?.(place())}
      onSelect={() => props.onSelect(place())}
    />
  );

  return (
    <ul
      ref={(element) => (list = element)}
      class={["grid gap-x-1 gap-y-2.5 px-1", props.wide ? "grid-cols-1" : "grid-cols-2"]}
      style={{
        "padding-top": `${start() * height()}px`,
        "padding-bottom": `${(rows() - end()) * height() + 12}px`,
      }}
    >
      <Show
        when={props.readied}
        fallback={
          <For each={built()} keyed={(place) => place.id}>
            {(place) => tile(place)}
          </For>
        }
      >
        <For each={built()} keyed={false}>
          {(place, index) => tile(place, index < 6)}
        </For>
      </Show>
    </ul>
  );
}

export function PlaceStrip<T extends ListedPlace>(props: {
  places: T[];
  onSelect: (place: T) => void;
}) {
  let strip!: HTMLUListElement;
  const shown = () => props.places.slice(0, 30);

  createEffect(
    () => props.places.map((place) => place.id).join(" "),
    () => {
      strip.scrollLeft = 0;
    },
  );

  return (
    <div class="h-(--strip) shrink-0 bg-well">
      <ul
        ref={(element) => (strip = element)}
        class="grid size-full snap-x snap-mandatory auto-cols-[100%] grid-flow-col overflow-x-auto overscroll-x-contain [scrollbar-width:none] *:snap-start *:snap-always"
      >
        <For each={shown()} keyed={false}>
          {(place, index) => (
            <PlaceTile
              name={place().name}
              detail={place().detail}
              streamer={place().streamer}
              picture={place().picture}
              accent={place().accent}
              live={place().live}
              readied={index < 6}
              flush
              position={shown().length > 1 ? `${index + 1}/${shown().length}` : undefined}
              onSelect={() => props.onSelect(place())}
            />
          )}
        </For>
      </ul>
    </div>
  );
}

function TilePicture(props: {
  link: string | null;
  readied?: boolean;
  flush?: boolean;
  onBroken: (link: string) => void;
}) {
  const shape = () => Math.max(1, Math.min(16 / 9, (props.link && shapes[props.link]) || 16 / 9));

  return (
    <Show
      when={props.link}
      fallback={
        <span class="flex size-full items-center justify-center bg-well">
          <Icon name="location" class="size-6 text-leaf" />
        </span>
      }
    >
      {(link) => (
        <>
          <Show when={shape() < 16 / 9}>
            <>
              <img
                decoding="async"
                src={link()}
                alt=""
                referrerpolicy="no-referrer"
                class="absolute inset-0 size-full object-cover"
              />
              <img
                decoding="async"
                src={link()}
                alt=""
                referrerpolicy="no-referrer"
                class="absolute top-[45%] left-[45%] size-[10%] scale-[13] object-cover blur-[2px] will-change-transform"
              />
            </>
          </Show>
          <span
            class="relative h-full"
            style={
              props.flush && shape() === 16 / 9 ? { width: "100%" } : { "aspect-ratio": shape() }
            }
          >
            <img
              decoding="async"
              src={link()}
              alt=""
              loading={props.readied ? "eager" : "lazy"}
              referrerpolicy="no-referrer"
              class={[
                "absolute inset-0 size-full object-cover",
                { invisible: shapes[link()] === undefined },
              ]}
              onLoad={(event) => learnPicture(link(), event.currentTarget)}
              onError={() => props.onBroken(link())}
            />
          </span>
        </>
      )}
    </Show>
  );
}

function PlaceTile(props: {
  name: string;
  detail?: string;
  streamer?: ListedStreamer;
  picture: string | null;
  accent?: string | null;
  live?: boolean;
  readied?: boolean;
  flush?: boolean;
  position?: string;
  onAim?: () => void;
  onSelect: () => void;
}) {
  let aiming: number | undefined;
  const aim = (delay: number) => {
    clearTimeout(aiming);
    aiming = window.setTimeout(() => props.onAim?.(), delay);
  };
  const leave = () => clearTimeout(aiming);
  const [broken, setBroken] = createSignal<string | null>(null);
  const picture = () => (props.picture === broken() ? null : props.picture);
  let layered = 0;
  let clearing: number | undefined;
  const [layers, setLayers] = createSignal([{ id: 0, link: untrack(picture) }]);

  createEffect(picture, (link) => {
    clearTimeout(clearing);
    setLayers((known) => {
      if (known[known.length - 1].link === link) {
        return known;
      }
      return [...(props.readied ? known.slice(-2) : []), { id: ++layered, link }];
    });
    clearing = window.setTimeout(() => setLayers((known) => known.slice(-1)), 500);
  });

  onCleanup(() => {
    clearTimeout(clearing);
    leave();
  });

  return (
    <li class="min-w-0">
      <button
        {...accentAttributes(props.accent)}
        type="button"
        title={[props.name, props.streamer?.name, props.detail].filter(Boolean).join(" · ")}
        class={[
          "group flex w-full flex-col gap-0.5 text-left",
          { "mx-auto h-full max-w-[calc(var(--strip)*16/9)]": props.flush === true },
        ]}
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") {
            aim(100);
          }
        }}
        onPointerDown={(event) => aim(event.pointerType === "mouse" ? 0 : 50)}
        onPointerLeave={leave}
        onPointerCancel={leave}
        onClick={() => props.onSelect()}
      >
        <span
          class={[
            "relative flex w-full items-center justify-center overflow-hidden bg-well",
            props.flush
              ? "h-full"
              : "aspect-video rounded-2xl border border-line transition-colors group-hover:border-leaf/50",
          ]}
        >
          <For each={layers()} keyed={(layer) => layer.id}>
            {(layer) => (
              <span
                class={[
                  "absolute inset-0 flex items-center justify-center",
                  {
                    "opacity-0 transition-opacity delay-300 duration-200":
                      layer().id !== layers()[layers().length - 1].id,
                  },
                ]}
              >
                <TilePicture
                  link={layer().link}
                  readied={props.readied}
                  flush={props.flush}
                  onBroken={setBroken}
                />
              </span>
            )}
          </For>
          <Show when={props.flush}>
            <span
              class={[
                "absolute inset-x-0 bottom-0 truncate bg-linear-to-t from-black/75 to-transparent pt-8 pr-3 pb-3 text-[16px] leading-tight font-semibold text-white",
                props.streamer ? "pl-12" : "pl-3",
              ]}
            >
              {props.name}
            </span>
          </Show>
          <Show when={props.live}>
            <span class="absolute top-2 left-2 flex">
              <LiveBadge />
            </span>
          </Show>
          <Show when={props.streamer}>
            {(streamer) => (
              <Avatar
                picked={streamer()}
                class="absolute bottom-2 left-2 size-7 text-[12px] shadow-md ring-2 ring-white"
              />
            )}
          </Show>
          <Show when={props.position}>
            <span class="absolute top-2 right-2 rounded-full bg-black/55 px-2.5 py-1 text-[12px] leading-none font-bold text-white tabular-nums">
              {props.position}
            </span>
          </Show>
          <Show when={!props.flush && props.detail}>
            <span class="absolute right-2 bottom-2 max-w-[calc(100%-3.5rem)] truncate rounded-full bg-black/55 px-2.5 py-1 text-[12px] leading-none font-bold text-white opacity-0 backdrop-blur-sm transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
              {props.detail}
            </span>
          </Show>
        </span>
        <Show when={!props.flush}>
          <span class="truncate px-1 text-[16px] leading-tight font-semibold">{props.name}</span>
        </Show>
      </button>
    </li>
  );
}
