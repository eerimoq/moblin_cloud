import { liveStreams, withoutApart, type LiveStream, type Streamers } from "../data/places";
import { shownStreamer } from "../data/remoteControl";
import type { Pin } from "./placePins";

const every = 5 * 60 * 1000;

export function followLive(
  onAnswer: (answer: { streams: LiveStream[]; streamers: Streamers }) => void,
) {
  let asked = 0;
  const ask = () => {
    asked = Date.now();
    liveStreams()
      .then(onAnswer)
      .catch(() => {});
  };
  const visible = () => document.visibilityState === "visible";
  const tick = () => {
    if (visible()) {
      ask();
    }
  };
  const shown = () => {
    if (visible() && Date.now() - asked >= every) {
      ask();
    }
  };
  ask();
  const timer = setInterval(tick, every);
  document.addEventListener("visibilitychange", shown);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", shown);
  };
}

export function withLive(
  pins: Pin[],
  streams: LiveStream[],
  streamers: Streamers,
  grouped: (stream: LiveStream) => boolean = () => true,
): Pin[] {
  const live = new Map(streams.map((stream) => [stream.place, stream]));
  const drawn = new Set(pins.map((pin) => pin.id));
  const apart = streams.filter(
    (stream) => !drawn.has(stream.place) && streamers[stream.page] && grouped(stream),
  );
  const marked = withoutApart(pins, apart).map((pin) => {
    const stream = live.get(pin.id);
    return stream ? { ...pin, picture: stream.thumbnail ?? pin.picture, live: true } : pin;
  });
  return [
    ...marked,
    ...streams.flatMap((stream): Pin[] => {
      const owner = streamers[stream.page];
      const streamer = owner && shownStreamer(owner, null);
      return streamer && !drawn.has(stream.place)
        ? [
            {
              id: stream.place,
              latitude: stream.latitude,
              longitude: stream.longitude,
              name: stream.name,
              picture: stream.thumbnail ?? stream.picture,
              detail: streamer.name,
              avatar: streamer.avatar ?? undefined,
              owner: streamer.name,
              verified: streamer.verified,
              accent: owner.accent ?? undefined,
              live: true,
            },
          ]
        : [];
    }),
  ];
}
