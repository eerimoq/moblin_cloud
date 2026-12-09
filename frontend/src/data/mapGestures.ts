export type TouchPoint = { id: number; x: number; y: number; time: number };

export type MapGesture =
  | { kind: "secondTap" }
  | { kind: "doubleTap"; x: number; y: number }
  | { kind: "twoFingerTap"; x: number; y: number }
  | { kind: "dragStart"; x: number; y: number }
  | { kind: "drag"; dy: number }
  | { kind: "dragEnd" };

export const tapTime = 300;

function distance(a: TouchPoint, b: TouchPoint) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function mapGestures() {
  const down = new Map<number, TouchPoint>();
  let starts: TouchPoint[] = [];
  let moved = false;
  let lastTap: TouchPoint | undefined;
  let second: TouchPoint | undefined;
  let dragging = false;

  const endSecond = (): MapGesture | undefined => {
    const wasDragging = dragging;
    second = undefined;
    dragging = false;
    return wasDragging ? { kind: "dragEnd" } : undefined;
  };

  return {
    down(point: TouchPoint): MapGesture | undefined {
      if (down.has(point.id)) {
        return undefined;
      }
      if (down.size === 0) {
        starts = [];
        moved = false;
        if (lastTap && point.time - lastTap.time <= tapTime && distance(point, lastTap) <= 30) {
          second = point;
        }
        lastTap = undefined;
        down.set(point.id, point);
        starts.push(point);
        return second ? { kind: "secondTap" } : undefined;
      }
      down.set(point.id, point);
      starts.push(point);
      if (second) {
        moved = true;
        return endSecond();
      }
      return undefined;
    },
    move(point: TouchPoint): MapGesture | undefined {
      const start = down.get(point.id);
      if (!start) {
        return undefined;
      }
      if (second?.id === point.id) {
        if (dragging) {
          return { kind: "drag", dy: point.y - second.y };
        }
        if (distance(point, second) > 5) {
          dragging = true;
          return { kind: "dragStart", x: second.x, y: second.y };
        }
        return undefined;
      }
      if (distance(point, start) > 10) {
        moved = true;
      }
      return undefined;
    },
    up(point: TouchPoint): MapGesture | undefined {
      const start = down.get(point.id);
      if (!start) {
        return undefined;
      }
      down.delete(point.id);
      if (second?.id === point.id) {
        const ended = endSecond();
        if (ended) {
          return ended;
        }
        return point.time - start.time <= tapTime
          ? { kind: "doubleTap", x: start.x, y: start.y }
          : undefined;
      }
      if (down.size > 0 || moved || point.time - starts[0].time > tapTime) {
        return undefined;
      }
      if (starts.length === 1) {
        lastTap = { ...start, time: point.time };
        return undefined;
      }
      if (starts.length === 2) {
        return {
          kind: "twoFingerTap",
          x: (starts[0].x + starts[1].x) / 2,
          y: (starts[0].y + starts[1].y) / 2,
        };
      }
      return undefined;
    },
    cancel(id: number): MapGesture | undefined {
      if (!down.delete(id)) {
        return undefined;
      }
      moved = true;
      return second?.id === id ? endSecond() : undefined;
    },
  };
}
