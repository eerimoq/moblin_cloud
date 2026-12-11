import { createSignal, Show } from "solid-js";
import Icon from "./Icon";

export type RowDrag = ReturnType<typeof rowDrag>;

export function rowDrag(onMove: (from: number, to: number) => void) {
  const [dragging, setDragging] = createSignal<number | null>(null);
  const [dropAt, setDropAt] = createSignal<number | null>(null);

  const end = () => {
    setDragging(null);
    setDropAt(null);
  };

  return {
    dragging,
    dropAt,
    start: setDragging,
    end,
    rowClass: (index: number) => [
      "relative flex items-start gap-3 rounded-2xl transition-opacity",
      {
        "opacity-35 outline-2 outline-dashed outline-offset-4 outline-leaf": dragging() === index,
      },
    ],
    row: (index: number) => ({
      onDragOver: (event: DragEvent) => {
        if (dragging() !== null) {
          event.preventDefault();
          setDropAt(index);
        }
      },
      onDragLeave: (event: DragEvent & { currentTarget: HTMLElement }) => {
        if (
          dropAt() === index &&
          !event.currentTarget.contains(event.relatedTarget as Node | null)
        ) {
          setDropAt(null);
        }
      },
      onDrop: (event: DragEvent) => {
        const from = dragging();
        if (from === null) {
          return;
        }
        event.preventDefault();
        end();
        if (from !== index) {
          onMove(from, index);
        }
      },
    }),
  };
}

export function DropMark(props: { drag: RowDrag; index: number }) {
  const from = () => props.drag.dragging();

  return (
    <Show when={props.drag.dropAt() === props.index && from() !== null && from() !== props.index}>
      <span
        class={[
          "pointer-events-none absolute inset-x-0 h-1 rounded-full bg-leaf",
          (from() ?? 0) > props.index ? "-top-2" : "-bottom-2",
        ]}
      />
    </Show>
  );
}

export function DragHandle(props: { drag: RowDrag; index: number; text: string }) {
  return (
    <span
      class="flex w-6 shrink-0 cursor-grab items-center justify-center self-stretch text-muted hover:text-ink active:cursor-grabbing"
      draggable="true"
      onDragStart={(event) => {
        props.drag.start(props.index);
        event.dataTransfer?.setData("text/plain", props.text);
        const row = event.currentTarget.parentElement;
        if (row) {
          const box = row.getBoundingClientRect();
          event.dataTransfer?.setDragImage(row, event.clientX - box.left, event.clientY - box.top);
        }
      }}
      onDragEnd={() => props.drag.end()}
    >
      <Icon name="menu" class="size-5" />
    </span>
  );
}
