import { createMemo, createSignal, For, Show } from "solid-js";
import Icon from "../Icon";
import { widgetIcon } from "./icons";
import {
  hasCrop,
  hasPosition,
  hasSize,
  hasWidthAndHeight,
  type SettingsAlignment,
  type SettingsScene,
  type SettingsWidget,
  widgetLayoutWidthAndHeightRange,
} from "../../data/moblinSettings";
import {
  clamped,
  distance,
  hitRect,
  isHorizontalEdge,
  rectContains,
  rectMaxX,
  rectMaxY,
  rectMidX,
  rectMidY,
  sceneEditorCropEdgeRange,
  sceneEditorCroppedEdges,
  sceneEditorCroppedRect,
  sceneEditorEdgePoint,
  sceneEditorEdges,
  sceneEditorFixedPoint,
  sceneEditorHandlePoint,
  sceneEditorResizeAxis,
  sceneEditorResizedRect,
  sceneEditorSnapAxis,
  sceneEditorSnapEdge,
  sceneEditorSnapResizeAxis,
  sceneEditorTapSelection,
  sceneEditorUncroppedRect,
  widgetOutlineViewRect,
  type SceneEditorEdge,
} from "../../data/sceneEditorGeometry";
import {
  layoutCrop,
  toPixels,
  type Point,
  type Rect,
  type Size,
  type WidgetOutline,
} from "../../data/widgetOutlines";

type Edit = {
  outline: WidgetOutline;
  mode: "move" | "resize" | "crop";
  anchor: SettingsAlignment;
  startSize: number;
  rect: Rect;
  guideX?: number;
  guideY?: number;
  edge?: SceneEditorEdge;
  uncroppedRect?: Rect;
  startTranslation?: Size;
};

const edgeClips: Record<SceneEditorEdge, string> = {
  left: "inset(0 calc(100% - 2px) 0 0)",
  right: "inset(0 0 0 calc(100% - 2px))",
  top: "inset(0 0 calc(100% - 2px) 0)",
  bottom: "inset(calc(100% - 2px) 0 0 0)",
};

const handleAnchors: SettingsAlignment[] = ["TopLeft", "TopRight", "BottomLeft", "BottomRight"];

const sceneWidgetPalette = [
  "var(--color-phone-green)",
  "var(--color-phone-pink)",
  "var(--color-phone-purple)",
  "var(--color-phone-mint)",
  "var(--color-phone-brown)",
  "var(--color-phone-indigo)",
];

export const sceneWidgetColors = (
  outlines: WidgetOutline[],
  scenes: SettingsScene[],
  widgets: SettingsWidget[],
) => {
  const indexOf = (items: { id: string }[], id: string) => {
    const index = items.findIndex((item) => item.id.toUpperCase() === id.toUpperCase());
    return index < 0 ? Infinity : index;
  };
  const order = (outline: WidgetOutline) => [
    indexOf(scenes, outline.scene.id),
    indexOf(widgets, outline.widget.id),
  ];
  const sorted = outlines
    .filter((outline) => outline.widget.type === "Scene")
    .map((outline) => ({ outline, order: order(outline) }))
    .sort(
      (first, second) => first.order[0]! - second.order[0]! || first.order[1]! - second.order[1]!,
    );
  const colors = new Map<string, string>();
  sorted.forEach(({ outline }, index) => {
    colors.set(outline.sceneWidget.id, sceneWidgetPalette[index % sceneWidgetPalette.length]!);
  });
  return colors;
};

export const sceneWidgetColor = (outline: WidgetOutline, colors: Map<string, string>) =>
  outline.widget.type === "Scene"
    ? colors.get(outline.sceneWidget.id)
    : outline.parentSceneWidgetId === undefined
      ? undefined
      : colors.get(outline.parentSceneWidgetId);

type LabelRow = { row: number; depth: number };

export default function Canvas(props: {
  outlines: WidgetOutline[];
  scenes: SettingsScene[];
  widgets: SettingsWidget[];
  canvas: Size;
  size: Size;
  selected: string | null;
  onSelect: (id: string | null) => void;
  onMove: (outline: WidgetOutline, rect: Rect) => void;
  onResize: (outline: WidgetOutline, size: number, rect: Rect) => void;
  onResizeWidthAndHeight: (outline: WidgetOutline, rect: Rect) => void;
  onCrop: (outline: WidgetOutline, rect: Rect, uncroppedRect: Rect) => void;
  onEditStart: (outline: WidgetOutline) => void;
  onEditEnd: () => void;
  readOnly?: boolean;
}) {
  const [edit, setEdit] = createSignal<Edit | null>(null);
  let lastTap: Point | null = null;
  let surface: HTMLDivElement | undefined;
  let pressed: Point | null = null;

  const scale = () => props.canvas.width / props.size.width;
  const snapThreshold = () => 4 * scale();
  const selectedOutline = createMemo(() =>
    props.outlines.find((outline) => outline.id === props.selected),
  );
  const viewRect = (rect: Rect) => widgetOutlineViewRect(rect, props.canvas, props.size);
  const viewPoint = (point: Point): Point => {
    const rect = viewRect({ x: point.x, y: point.y, width: 0, height: 0 });
    return { x: rect.x, y: rect.y };
  };
  const canvasDelta = (translation: Size): Size => ({
    width: translation.width * scale(),
    height: translation.height * scale(),
  });
  const editDelta = (current: Edit, translation: Size): Size => {
    if (!current.startTranslation && (translation.width !== 0 || translation.height !== 0)) {
      current.startTranslation = translation;
    }
    const start = current.startTranslation ?? translation;
    return canvasDelta({
      width: translation.width - start.width,
      height: translation.height - start.height,
    });
  };
  const isTap = (translation: Size) => Math.hypot(translation.width, translation.height) < 2;
  const endEdit = () => {
    props.onEditEnd();
    setEdit(null);
  };
  const currentRect = (outline: WidgetOutline) => {
    const current = edit();
    return current && current.outline.id === outline.id ? current.rect : outline.rect;
  };
  const localPoint = (event: PointerEvent): Point => {
    const bounds = surface!.getBoundingClientRect();
    const factor = bounds.width / props.size.width;
    return { x: (event.clientX - bounds.left) / factor, y: (event.clientY - bounds.top) / factor };
  };
  const sceneWidgetLabelRows = createMemo(() => {
    const sceneWidgetOutlines = props.outlines.filter((outline) => outline.widget.type === "Scene");
    const rows = new Map<string, LabelRow>();
    const addRows = (outlines: WidgetOutline[], depth: number) => {
      for (const outline of outlines.slice().reverse()) {
        if (rows.has(outline.id)) {
          continue;
        }
        rows.set(outline.id, { row: rows.size, depth });
        addRows(
          sceneWidgetOutlines.filter(
            (candidate) => candidate.parentSceneWidgetId === outline.sceneWidget.id,
          ),
          depth + 1,
        );
      }
    };
    addRows(
      sceneWidgetOutlines.filter((outline) => outline.parentSceneWidgetId === undefined),
      0,
    );
    addRows(sceneWidgetOutlines, 0);
    return rows;
  });
  const colors = createMemo(() => sceneWidgetColors(props.outlines, props.scenes, props.widgets));
  const outlinesAt = (location: Point) => {
    const labelRows = sceneWidgetLabelRows();
    return props.outlines
      .map((outline, index) => {
        const hit = hitRect(viewRect(outline.rect), outline.sized, outline.alignment);
        return {
          outline,
          hit,
          area: hit.width * hit.height,
          order: labelRows.get(outline.id)?.row ?? props.outlines.length - index,
        };
      })
      .filter(({ hit }) => rectContains(hit, location))
      .sort((first, second) => first.area - second.area || first.order - second.order)
      .map(({ outline }) => outline);
  };
  const selectAt = (location: Point) => {
    const sameLocation = lastTap ? distance(lastTap, location) < 10 : false;
    lastTap = location;
    props.onSelect(
      sceneEditorTapSelection(
        outlinesAt(location).map((outline) => outline.id),
        props.selected,
        sameLocation,
      ),
    );
  };
  const isResizable = (outline: WidgetOutline) =>
    outline.sized && (hasSize(outline.widget.type) || hasWidthAndHeight(outline.widget.type));
  const snapTargetsX = (outline: WidgetOutline) =>
    outline.sized
      ? [outline.rect.x, rectMidX(outline.rect), rectMaxX(outline.rect)]
      : [outline.rect.x];
  const snapTargetsY = (outline: WidgetOutline) =>
    outline.sized
      ? [outline.rect.y, rectMidY(outline.rect), rectMaxY(outline.rect)]
      : [outline.rect.y];

  const moveChanged = (translation: Size) => {
    let current = edit();
    if (current) {
      current = { ...current };
    } else {
      const outline = selectedOutline();
      if (isTap(translation) || !outline || !hasPosition(outline.widget.type)) {
        return;
      }
      current = {
        outline,
        mode: "move",
        anchor: outline.alignment,
        startSize: outline.sceneWidget.size,
        rect: outline.rect,
      };
      props.onEditStart(outline);
    }
    if (current.mode !== "move") {
      return;
    }
    const delta = editDelta(current, translation);
    const rect = current.outline.rect;
    const position = { x: rect.x + delta.width, y: rect.y + delta.height };
    const others = props.outlines.filter((outline) => outline.id !== current.outline.id);
    const x = sceneEditorSnapAxis(
      position.x,
      rect.width,
      props.canvas.width,
      snapThreshold(),
      others.flatMap(snapTargetsX),
    );
    const y = sceneEditorSnapAxis(
      position.y,
      rect.height,
      props.canvas.height,
      snapThreshold(),
      others.flatMap(snapTargetsY),
    );
    const next: Edit = {
      ...current,
      rect: { ...rect, x: x.position, y: y.position },
      guideX: x.guide,
      guideY: y.guide,
    };
    setEdit(next);
    props.onMove(current.outline, next.rect);
  };

  const resize = (current: Edit, factor: number) => {
    if (current.mode !== "resize") {
      return;
    }
    const rect = current.outline.rect;
    const fixed = sceneEditorFixedPoint(rect, current.outline.alignment, current.anchor);
    const factors: [number, number] = [1 / current.startSize, 100 / current.startSize];
    let clampedFactor = clamped(factor, factors[0], factors[1]);
    const others = props.outlines.filter((outline) => outline.id !== current.outline.id);
    const threshold =
      snapThreshold() / distance(sceneEditorHandlePoint(rect, current.anchor), fixed);
    const x = sceneEditorSnapResizeAxis(
      [rect.x, rectMaxX(rect), rectMidX(rect)],
      fixed.x,
      clampedFactor,
      factors,
      threshold,
      [0, props.canvas.width / 2, props.canvas.width, ...others.flatMap(snapTargetsX)],
    );
    const y = sceneEditorSnapResizeAxis(
      [rect.y, rectMaxY(rect), rectMidY(rect)],
      fixed.y,
      clampedFactor,
      factors,
      threshold,
      [0, props.canvas.height / 2, props.canvas.height, ...others.flatMap(snapTargetsY)],
    );
    const next: Edit = { ...current, guideX: undefined, guideY: undefined };
    if (x && x.distance < (y?.distance ?? Infinity)) {
      clampedFactor = x.factor;
      next.guideX = x.guide;
    } else if (y) {
      clampedFactor = y.factor;
      next.guideY = y.guide;
    }
    next.rect = sceneEditorResizedRect(rect, fixed, clampedFactor);
    setEdit(next);
    props.onResize(current.outline, current.startSize * clampedFactor, next.rect);
  };

  const widthAndHeightFactors = (length: number, total: number): [number, number] => [
    toPixels(widgetLayoutWidthAndHeightRange[0], total) / length,
    toPixels(widgetLayoutWidthAndHeightRange[1], total) / length,
  ];

  const resizeWidthAndHeight = (current: Edit, start: Point, point: Point) => {
    if (current.mode !== "resize") {
      return;
    }
    const rect = current.outline.rect;
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }
    const fixed = sceneEditorFixedPoint(rect, current.outline.alignment, current.anchor);
    const others = props.outlines.filter((outline) => outline.id !== current.outline.id);
    const x = sceneEditorResizeAxis(
      start.x,
      point.x,
      fixed.x,
      [rect.x, rectMaxX(rect), rectMidX(rect)],
      widthAndHeightFactors(rect.width, props.canvas.width),
      snapThreshold(),
      [0, props.canvas.width / 2, props.canvas.width, ...others.flatMap(snapTargetsX)],
    );
    const y = sceneEditorResizeAxis(
      start.y,
      point.y,
      fixed.y,
      [rect.y, rectMaxY(rect), rectMidY(rect)],
      widthAndHeightFactors(rect.height, props.canvas.height),
      snapThreshold(),
      [0, props.canvas.height / 2, props.canvas.height, ...others.flatMap(snapTargetsY)],
    );
    const next: Edit = {
      ...current,
      rect: sceneEditorResizedRect(rect, fixed, x.factor, y.factor),
      guideX: x.guide,
      guideY: y.guide,
    };
    setEdit(next);
    props.onResizeWidthAndHeight(current.outline, next.rect);
  };

  const handleChanged = (outline: WidgetOutline, anchor: SettingsAlignment, translation: Size) => {
    let started = edit();
    if (!started) {
      started = {
        outline,
        mode: "resize",
        anchor,
        startSize: outline.sceneWidget.size,
        rect: outline.rect,
      };
      props.onEditStart(outline);
    }
    started = { ...started };
    const delta = editDelta(started, translation);
    setEdit(started);
    const current = started.outline;
    const fixed = sceneEditorFixedPoint(current.rect, current.alignment, started.anchor);
    const start = sceneEditorHandlePoint(current.rect, started.anchor);
    const point = { x: start.x + delta.width, y: start.y + delta.height };
    if (hasWidthAndHeight(current.widget.type)) {
      resizeWidthAndHeight(started, start, point);
      return;
    }
    const startDistance = distance(start, fixed);
    if (startDistance <= 0) {
      return;
    }
    resize(started, distance(point, fixed) / startDistance);
  };

  const isCroppable = (outline: WidgetOutline) => outline.sized && hasCrop(outline.widget.type);
  const cropEdges = (outline: WidgetOutline) => {
    const rect = viewRect(currentRect(outline));
    return sceneEditorEdges.filter(
      (edge) =>
        (edit()?.mode === "crop" && edit()?.edge === edge) ||
        (isHorizontalEdge(edge) ? rect.height : rect.width) >= 76,
    );
  };
  const croppedEdges = (outline: WidgetOutline) =>
    isCroppable(outline) ? sceneEditorCroppedEdges(layoutCrop(outline.sceneWidget)) : [];

  const cropHandleChanged = (outline: WidgetOutline, edge: SceneEditorEdge, translation: Size) => {
    let current = edit();
    if (current) {
      current = { ...current };
    } else {
      current = {
        outline,
        mode: "crop",
        anchor: outline.alignment,
        startSize: outline.sceneWidget.size,
        rect: outline.rect,
        edge,
        uncroppedRect: sceneEditorUncroppedRect(outline.rect, layoutCrop(outline.sceneWidget)),
      };
      props.onEditStart(outline);
    }
    if (current.mode !== "crop" || !current.edge || !current.uncroppedRect) {
      return;
    }
    const rect = current.outline.rect;
    const delta = editDelta(current, translation);
    const start = sceneEditorEdgePoint(rect, current.edge);
    const others = props.outlines.filter((candidate) => candidate.id !== current.outline.id);
    const positions = sceneEditorCropEdgeRange(
      rect,
      current.uncroppedRect,
      props.canvas,
      current.edge,
    );
    const horizontal = isHorizontalEdge(current.edge);
    const snap = horizontal
      ? sceneEditorSnapEdge(start.x + delta.width, positions, snapThreshold(), [
          0,
          props.canvas.width / 2,
          props.canvas.width,
          ...others.flatMap(snapTargetsX),
        ])
      : sceneEditorSnapEdge(start.y + delta.height, positions, snapThreshold(), [
          0,
          props.canvas.height / 2,
          props.canvas.height,
          ...others.flatMap(snapTargetsY),
        ]);
    const next: Edit = {
      ...current,
      rect: sceneEditorCroppedRect(rect, current.edge, snap.position),
      guideX: horizontal ? snap.guide : undefined,
      guideY: horizontal ? undefined : snap.guide,
    };
    setEdit(next);
    props.onCrop(current.outline, next.rect, current.uncroppedRect);
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) {
      return;
    }
    surface?.setPointerCapture(event.pointerId);
    pressed = localPoint(event);
  };
  const onPointerMove = (event: PointerEvent) => {
    if (!pressed || props.readOnly) {
      return;
    }
    const point = localPoint(event);
    moveChanged({ width: point.x - pressed.x, height: point.y - pressed.y });
  };
  const onPointerUp = (event: PointerEvent) => {
    if (!pressed) {
      return;
    }
    const point = localPoint(event);
    const tap = !edit() && isTap({ width: point.x - pressed.x, height: point.y - pressed.y });
    pressed = null;
    endEdit();
    if (tap) {
      selectAt(point);
    }
  };

  const color = (outline: WidgetOutline, selected: boolean) =>
    selected
      ? "var(--color-phone-tint)"
      : (sceneWidgetColor(outline, colors()) ??
        (outline.inScene ? "white" : "var(--color-phone-border)"));
  const selectedFill = "color-mix(in srgb, var(--color-phone-tint) 25%, transparent)";

  const outlineView = (outline: WidgetOutline) => {
    const selected = () => outline.id === props.selected;
    const rect = () => viewRect(currentRect(outline));
    const stroke = () => color(outline, selected());
    const dash = () => (outline.inScene && outline.enabled && outline.front ? undefined : "4 4");
    const dotSize = () => (selected() ? 12 : 8);
    return (
      <div class="pointer-events-none absolute inset-0">
        <Show
          when={outline.sized}
          fallback={
            <>
              <div
                class="absolute rounded-full"
                style={{
                  left: `${rect().x - 16}px`,
                  top: `${rect().y - 16}px`,
                  width: "32px",
                  height: "32px",
                  border: `${selected() ? 2 : 1}px ${dash() ? "dashed" : "solid"} ${stroke()}`,
                  background: selected() ? selectedFill : "transparent",
                }}
              />
              <div
                class="absolute rounded-full"
                style={{
                  left: `${rect().x - dotSize() / 2}px`,
                  top: `${rect().y - dotSize() / 2}px`,
                  width: `${dotSize()}px`,
                  height: `${dotSize()}px`,
                  background: stroke(),
                }}
              />
            </>
          }
        >
          <div
            class="absolute"
            style={{
              left: `${rect().x}px`,
              top: `${rect().y}px`,
              width: `${rect().width}px`,
              height: `${rect().height}px`,
              border: `${selected() ? 2 : 1}px ${dash() ? "dashed" : "solid"} ${stroke()}`,
              background: selected() ? selectedFill : "transparent",
            }}
          />
          <Show when={selected()}>
            <For each={croppedEdges(outline)}>
              {(edge) => (
                <div
                  class="absolute"
                  style={{
                    left: `${rect().x}px`,
                    top: `${rect().y}px`,
                    width: `${rect().width}px`,
                    height: `${rect().height}px`,
                    border: `2px ${dash() ? "dashed" : "solid"} var(--color-phone-orange)`,
                    "clip-path": edgeClips[edge],
                  }}
                />
              )}
            </For>
          </Show>
        </Show>
      </div>
    );
  };

  const outlineLabelView = (outline: WidgetOutline) => {
    const selected = () => outline.id === props.selected;
    const rect = () => viewRect(currentRect(outline));
    const labelRow = () => sceneWidgetLabelRows().get(outline.id) ?? { row: 0, depth: 0 };
    const labelColor = () => sceneWidgetColor(outline, colors());
    const labelY = () =>
      rect().y > 24 && !outline.sized ? rect().y - 24 : rect().y + 4 + 24 * labelRow().row;
    return (
      <div class="pointer-events-none absolute inset-0 flex flex-col items-start">
        <div class="min-h-0" style={{ flex: `0 1 ${Math.max(labelY(), 0)}px` }} />
        <div class="flex w-full shrink-0">
          <div
            class="min-w-0"
            style={{ flex: `0 1 ${Math.max(rect().x + 4 + 16 * labelRow().depth, 0)}px` }}
          />
          <div
            class={[
              "flex shrink-0 items-center gap-[3px] rounded-[3px] px-[4px] py-[2px] text-[13px] leading-[16px] whitespace-nowrap text-white",
              selected() ? "bg-phone-tint font-semibold" : "bg-black/60",
            ]}
            style={{
              background:
                selected() || !labelColor()
                  ? undefined
                  : `color-mix(in srgb, ${labelColor()} 80%, transparent)`,
            }}
          >
            <Icon name={widgetIcon(outline.widget.type)} class="size-[13px]" />
            <span>{outline.widget.name}</span>
          </div>
        </div>
      </div>
    );
  };

  const guideLine = (start: Point, end: Point) => {
    const from = viewPoint(start);
    const to = viewPoint(end);
    return (
      <line
        x1={from.x}
        y1={from.y}
        x2={to.x}
        y2={to.y}
        stroke="var(--color-phone-warn)"
        stroke-width="1"
      />
    );
  };
  const resizedOutline = () => {
    const outline = selectedOutline();
    return props.readOnly || !outline || !isResizable(outline) || edit()?.mode === "move"
      ? undefined
      : outline;
  };

  const croppedOutline = () => {
    const outline = selectedOutline();
    return props.readOnly || !outline || !isCroppable(outline) || edit()?.mode === "move"
      ? undefined
      : outline;
  };

  const cropHandleView = (outline: () => WidgetOutline, edge: SceneEditorEdge) => {
    const point = () => viewPoint(sceneEditorEdgePoint(currentRect(outline()), edge));
    const horizontal = isHorizontalEdge(edge);
    let handlePressed: Point | null = null;
    const released = () => {
      handlePressed = null;
      endEdit();
    };
    return (
      <div
        class={[
          "absolute grid -translate-1/2 place-items-center",
          horizontal ? "h-[32px] w-[44px] cursor-ew-resize" : "h-[44px] w-[32px] cursor-ns-resize",
        ]}
        style={{ left: `${point().x}px`, top: `${point().y}px` }}
        onPointerDown={(event) => {
          event.stopPropagation();
          if (event.button !== 0) {
            return;
          }
          event.currentTarget.setPointerCapture(event.pointerId);
          handlePressed = localPoint(event);
        }}
        onPointerMove={(event) => {
          if (!handlePressed) {
            return;
          }
          const local = localPoint(event);
          cropHandleChanged(outline(), edge, {
            width: local.x - handlePressed.x,
            height: local.y - handlePressed.y,
          });
        }}
        onPointerUp={released}
        onPointerCancel={released}
      >
        <span
          class={[
            "rounded-full border-2 border-white",
            horizontal ? "h-[24px] w-[10px]" : "h-[10px] w-[24px]",
            croppedEdges(outline()).includes(edge) ? "bg-phone-orange" : "bg-phone-tint",
          ]}
        />
      </div>
    );
  };

  const handleView = (outline: () => WidgetOutline, anchor: SettingsAlignment) => {
    const point = () => viewPoint(sceneEditorHandlePoint(currentRect(outline()), anchor));
    let handlePressed: Point | null = null;
    const released = () => {
      handlePressed = null;
      endEdit();
    };
    return (
      <div
        class={[
          "absolute grid size-[44px] -translate-1/2 place-items-center",
          anchor === "TopLeft" || anchor === "BottomRight"
            ? "cursor-nwse-resize"
            : "cursor-nesw-resize",
        ]}
        style={{ left: `${point().x}px`, top: `${point().y}px` }}
        onPointerDown={(event) => {
          event.stopPropagation();
          if (event.button !== 0) {
            return;
          }
          event.currentTarget.setPointerCapture(event.pointerId);
          handlePressed = localPoint(event);
        }}
        onPointerMove={(event) => {
          if (!handlePressed) {
            return;
          }
          const local = localPoint(event);
          handleChanged(outline(), anchor, {
            width: local.x - handlePressed.x,
            height: local.y - handlePressed.y,
          });
        }}
        onPointerUp={released}
        onPointerCancel={released}
      >
        <span class="size-[20px] rounded-full border-2 border-white bg-phone-tint" />
      </div>
    );
  };

  return (
    <div
      ref={(element) => (surface = element)}
      class="absolute inset-0 touch-none overflow-hidden select-none"
      style={{ width: `${props.size.width}px`, height: `${props.size.height}px` }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        pressed = null;
        endEdit();
      }}
    >
      <For each={props.outlines.filter((outline) => outline.id !== props.selected)}>
        {outlineView}
      </For>
      <Show when={selectedOutline()} keyed>
        {outlineView}
      </Show>
      <For each={props.outlines.filter((outline) => outline.id !== props.selected)}>
        {outlineLabelView}
      </For>
      <Show when={selectedOutline()} keyed>
        {outlineLabelView}
      </Show>
      <svg
        class="pointer-events-none absolute inset-0"
        width={props.size.width}
        height={props.size.height}
      >
        <Show when={edit()?.mode === "crop" && edit()?.uncroppedRect}>
          {(uncropped) => (
            <rect
              x={viewRect(uncropped()).x}
              y={viewRect(uncropped()).y}
              width={viewRect(uncropped()).width}
              height={viewRect(uncropped()).height}
              fill="none"
              stroke="var(--color-phone-tint)"
              stroke-width="1"
              stroke-dasharray="4 4"
            />
          )}
        </Show>
        <Show when={edit()}>
          {(current) => (
            <>
              <Show when={current().guideX !== undefined}>
                {guideLine(
                  { x: current().guideX!, y: 0 },
                  { x: current().guideX!, y: props.canvas.height },
                )}
              </Show>
              <Show when={current().guideY !== undefined}>
                {guideLine(
                  { x: 0, y: current().guideY! },
                  { x: props.canvas.width, y: current().guideY! },
                )}
              </Show>
            </>
          )}
        </Show>
      </svg>
      <Show when={croppedOutline()}>
        {(outline) => (
          <For each={cropEdges(outline())}>{(edge) => cropHandleView(outline, edge)}</For>
        )}
      </Show>
      <Show when={resizedOutline()}>
        {(outline) => <For each={handleAnchors}>{(anchor) => handleView(outline, anchor)}</For>}
      </Show>
    </div>
  );
}
