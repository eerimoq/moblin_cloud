import {
  isHorizontalCenter,
  isLeft,
  isTop,
  isVerticalCenter,
  mirrorPositionHorizontally,
  mirrorPositionVertically,
  type SettingsAlignment,
} from "./moblinSettings";
import {
  cropFields,
  layoutPosition,
  type Layout,
  type LayoutCrop,
  type Point,
  type Rect,
  type Size,
} from "./widgetOutlines";

export const clamped = (value: number, minimum: number, maximum: number) =>
  Math.min(maximum, Math.max(minimum, value));

export const distance = (first: Point, second: Point) =>
  Math.hypot(first.x - second.x, first.y - second.y);

export const rectMaxX = (rect: Rect) => rect.x + rect.width;
export const rectMaxY = (rect: Rect) => rect.y + rect.height;
export const rectMidX = (rect: Rect) => rect.x + rect.width / 2;
export const rectMidY = (rect: Rect) => rect.y + rect.height / 2;

export const widgetOutlineViewRect = (rect: Rect, canvas: Size, size: Size): Rect => {
  const scale = canvas.width / size.width;
  return {
    x: rect.x / scale,
    y: rect.y / scale,
    width: rect.width / scale,
    height: rect.height / scale,
  };
};

export type Snap = { position: number; guide?: number };

export const sceneEditorSnapAxis = (
  position: number,
  length: number,
  total: number,
  threshold: number,
  targets: number[],
): Snap => {
  const [low, high] = [-length, total];
  const clampedPosition = clamped(position, low, high);
  const candidates: Snap[] = [
    { position: 0 },
    { position: total - length },
    { position: (total - length) / 2, guide: total / 2 },
  ];
  for (const target of targets) {
    for (const anchor of [0, length / 2, length]) {
      candidates.push({ position: target - anchor, guide: target });
    }
  }
  let closest: Snap | undefined;
  for (const candidate of candidates) {
    if (candidate.position < low || candidate.position > high) {
      continue;
    }
    if (
      !closest ||
      Math.abs(candidate.position - clampedPosition) < Math.abs(closest.position - clampedPosition)
    ) {
      closest = candidate;
    }
  }
  if (closest && Math.abs(closest.position - clampedPosition) < threshold) {
    return closest;
  }
  return { position: clampedPosition };
};

export type ResizeSnap = { factor: number; distance: number; guide: number };

export const sceneEditorSnapResizeAxis = (
  edges: number[],
  fixed: number,
  factor: number,
  factors: [number, number],
  threshold: number,
  targets: number[],
): ResizeSnap | undefined => {
  let closest: ResizeSnap | undefined;
  for (const edge of edges) {
    if (Math.abs(edge - fixed) <= 1) {
      continue;
    }
    for (const target of targets) {
      const snapFactor = (target - fixed) / (edge - fixed);
      const snapDistance = Math.abs(snapFactor - factor);
      if (
        snapDistance < threshold &&
        snapFactor >= factors[0] &&
        snapFactor <= factors[1] &&
        snapDistance < (closest?.distance ?? Infinity) - 1e-9
      ) {
        closest = { factor: snapFactor, distance: snapDistance, guide: target };
      }
    }
  }
  return closest;
};

export type SceneEditorAxisResize = { factor: number; guide?: number };

export const sceneEditorResizeAxis = (
  start: number,
  current: number,
  fixed: number,
  edges: number[],
  factors: [number, number],
  threshold: number,
  targets: number[],
): SceneEditorAxisResize => {
  const startDistance = Math.abs(start - fixed);
  if (startDistance <= 1) {
    return { factor: 1 };
  }
  const factor = clamped((current - fixed) / (start - fixed), factors[0], factors[1]);
  const snap = sceneEditorSnapResizeAxis(
    edges,
    fixed,
    factor,
    factors,
    threshold / startDistance,
    targets,
  );
  if (!snap) {
    return { factor };
  }
  return { factor: snap.factor, guide: snap.guide };
};

export const sceneEditorHandlePoint = (rect: Rect, alignment: SettingsAlignment): Point => ({
  x: mirrorPositionHorizontally(alignment) ? rect.x : rectMaxX(rect),
  y: mirrorPositionVertically(alignment) ? rect.y : rectMaxY(rect),
});

export const sceneEditorFixedPoint = (
  rect: Rect,
  alignment: SettingsAlignment,
  anchor: SettingsAlignment,
): Point => ({
  x: isHorizontalCenter(alignment) ? rectMidX(rect) : isLeft(anchor) ? rect.x : rectMaxX(rect),
  y: isVerticalCenter(alignment) ? rectMidY(rect) : isTop(anchor) ? rect.y : rectMaxY(rect),
});

export const sceneEditorResizedRect = (
  rect: Rect,
  fixed: Point,
  factorX: number,
  factorY = factorX,
): Rect => ({
  x: fixed.x + (rect.x - fixed.x) * factorX,
  y: fixed.y + (rect.y - fixed.y) * factorY,
  width: rect.width * factorX,
  height: rect.height * factorY,
});

export type SceneEditorEdge = "left" | "right" | "top" | "bottom";

export const sceneEditorEdges: SceneEditorEdge[] = ["left", "right", "top", "bottom"];

export const isHorizontalEdge = (edge: SceneEditorEdge) => edge === "left" || edge === "right";

export const sceneEditorEdgePoint = (rect: Rect, edge: SceneEditorEdge): Point => {
  switch (edge) {
    case "left":
      return { x: rect.x, y: rectMidY(rect) };
    case "right":
      return { x: rectMaxX(rect), y: rectMidY(rect) };
    case "top":
      return { x: rectMidX(rect), y: rect.y };
    case "bottom":
      return { x: rectMidX(rect), y: rectMaxY(rect) };
  }
};

export const sceneEditorEdgeLine = (rect: Rect, edge: SceneEditorEdge): [Point, Point] => {
  switch (edge) {
    case "left":
      return [
        { x: rect.x, y: rect.y },
        { x: rect.x, y: rectMaxY(rect) },
      ];
    case "right":
      return [
        { x: rectMaxX(rect), y: rect.y },
        { x: rectMaxX(rect), y: rectMaxY(rect) },
      ];
    case "top":
      return [
        { x: rect.x, y: rect.y },
        { x: rectMaxX(rect), y: rect.y },
      ];
    case "bottom":
      return [
        { x: rect.x, y: rectMaxY(rect) },
        { x: rectMaxX(rect), y: rectMaxY(rect) },
      ];
  }
};

export const sceneEditorCroppedEdges = (crop: LayoutCrop): SceneEditorEdge[] =>
  sceneEditorEdges.filter((edge) => {
    switch (edge) {
      case "left":
        return crop.x > 0.0001;
      case "right":
        return crop.x + crop.width < 0.9999;
      case "top":
        return crop.y > 0.0001;
      case "bottom":
        return crop.y + crop.height < 0.9999;
    }
  });

export const sceneEditorUncroppedRect = (rect: Rect, crop: LayoutCrop): Rect => {
  const width = rect.width / crop.width;
  const height = rect.height / crop.height;
  return { x: rect.x - crop.x * width, y: rect.y - crop.y * height, width, height };
};

export const sceneEditorCropEdgeRange = (
  rect: Rect,
  uncroppedRect: Rect,
  canvas: Size,
  edge: SceneEditorEdge,
): [number, number] => {
  const minimumWidth = Math.min(0.05 * uncroppedRect.width, rect.width);
  const minimumHeight = Math.min(0.05 * uncroppedRect.height, rect.height);
  const limits = ((): [number, number] => {
    switch (edge) {
      case "left":
        return [
          Math.max(uncroppedRect.x, rectMaxX(rect) - canvas.width),
          rectMaxX(rect) - minimumWidth,
        ];
      case "right":
        return [rect.x + minimumWidth, Math.min(rectMaxX(uncroppedRect), rect.x + canvas.width)];
      case "top":
        return [
          Math.max(uncroppedRect.y, rectMaxY(rect) - canvas.height),
          rectMaxY(rect) - minimumHeight,
        ];
      case "bottom":
        return [rect.y + minimumHeight, Math.min(rectMaxY(uncroppedRect), rect.y + canvas.height)];
    }
  })();
  return [Math.min(...limits), Math.max(...limits)];
};

export const sceneEditorSnapEdge = (
  position: number,
  positions: [number, number],
  threshold: number,
  targets: number[],
): Snap => {
  const clampedPosition = clamped(position, positions[0], positions[1]);
  let closest: number | undefined;
  for (const target of targets) {
    if (target < positions[0] || target > positions[1]) {
      continue;
    }
    if (
      closest === undefined ||
      Math.abs(target - clampedPosition) < Math.abs(closest - clampedPosition)
    ) {
      closest = target;
    }
  }
  if (closest !== undefined && Math.abs(closest - clampedPosition) < threshold) {
    return { position: closest, guide: closest };
  }
  return { position: clampedPosition };
};

export const sceneEditorCroppedRect = (
  rect: Rect,
  edge: SceneEditorEdge,
  position: number,
): Rect => {
  switch (edge) {
    case "left":
      return { x: position, y: rect.y, width: rectMaxX(rect) - position, height: rect.height };
    case "right":
      return { x: rect.x, y: rect.y, width: position - rect.x, height: rect.height };
    case "top":
      return { x: rect.x, y: position, width: rect.width, height: rectMaxY(rect) - position };
    case "bottom":
      return { x: rect.x, y: rect.y, width: rect.width, height: position - rect.y };
  }
};

const layoutOffsetFromPosition = (
  position: number,
  size: number,
  total: number,
  center: boolean,
  near: boolean,
) =>
  clamped(
    center
      ? ((position + size / 2 - total / 2) * 100) / total
      : near
        ? (position * 100) / total
        : ((total - position - size) * 100) / total,
    -100,
    100,
  );

export const sceneEditorLayout = <T extends Layout>(layout: T, rect: Rect, canvas: Size): T => ({
  ...layout,
  x: layoutOffsetFromPosition(
    rect.x,
    rect.width,
    canvas.width,
    isHorizontalCenter(layout.alignment),
    isLeft(layout.alignment),
  ),
  y: layoutOffsetFromPosition(
    rect.y,
    rect.height,
    canvas.height,
    isVerticalCenter(layout.alignment),
    isTop(layout.alignment),
  ),
});

export const sceneEditorCroppedLayout = <T extends Layout>(
  layout: T,
  rect: Rect,
  uncroppedRect: Rect,
  canvas: Size,
): T => {
  const x = clamped((rect.x - uncroppedRect.x) / uncroppedRect.width, 0, 1);
  const y = clamped((rect.y - uncroppedRect.y) / uncroppedRect.height, 0, 1);
  const size = 100 * Math.max(rect.width / canvas.width, rect.height / canvas.height);
  const cropped: T = {
    ...layout,
    ...cropFields({
      x,
      y,
      width: Math.min(rect.width / uncroppedRect.width, 1 - x),
      height: Math.min(rect.height / uncroppedRect.height, 1 - y),
    }),
    size: clamped(size, 1, 100),
  };
  const fixed = sceneEditorFixedPoint(rect, layout.alignment, layout.alignment);
  return sceneEditorLayout(
    cropped,
    sceneEditorResizedRect(rect, fixed, cropped.size / size),
    canvas,
  );
};

export const sceneEditorAlignedLayout = <T extends Layout>(
  layout: T,
  alignment: SettingsAlignment,
  size: Size,
  canvas: Size,
): T => {
  const position = layoutPosition(layout, size, canvas);
  const rect = { x: position.x, y: position.y, width: size.width, height: size.height };
  return sceneEditorLayout({ ...layout, alignment }, rect, canvas);
};

export const sceneEditorTapSelection = (
  hitIds: string[],
  selectedId: string | null,
  sameLocation: boolean,
): string | null => {
  const index = selectedId === null ? -1 : hitIds.indexOf(selectedId);
  if (index < 0) {
    return hitIds[0] ?? null;
  }
  if (sameLocation) {
    return index + 1 < hitIds.length ? hitIds[index + 1]! : null;
  }
  return index === 0 ? null : (hitIds[0] ?? null);
};

export const hitRect = (rect: Rect, sized: boolean, alignment: SettingsAlignment): Rect => {
  if (sized) {
    const dx = Math.min(0, (rect.width - 44) / 2);
    const dy = Math.min(0, (rect.height - 44) / 2);
    return {
      x: rect.x + dx,
      y: rect.y + dy,
      width: rect.width - 2 * dx,
      height: rect.height - 2 * dy,
    };
  }
  const width = 120;
  const height = 60;
  const x = isHorizontalCenter(alignment)
    ? rect.x - width / 2
    : isLeft(alignment)
      ? rect.x - 22
      : rect.x - width + 22;
  const y = isVerticalCenter(alignment)
    ? rect.y - height / 2
    : isTop(alignment)
      ? rect.y - 22
      : rect.y - height + 22;
  return { x, y, width, height };
};

export const rectContains = (rect: Rect, point: Point) =>
  point.x >= rect.x && point.x <= rectMaxX(rect) && point.y >= rect.y && point.y <= rectMaxY(rect);
