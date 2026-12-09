import type { JSX } from "@solidjs/web";
import { createMemo, For, Show } from "solid-js";
import { parseMarkdown, type Block, type Inline } from "../data/markdown";

const headingClass = "font-title leading-snug font-bold text-balance text-ink";

function inlineElement(node: Inline): JSX.Element {
  switch (node.kind) {
    case "text":
      return node.text;
    case "bold":
      return <strong class="font-bold text-ink">{inlineElements(node.children)}</strong>;
    case "italic":
      return <em>{inlineElements(node.children)}</em>;
    case "strike":
      return <s>{inlineElements(node.children)}</s>;
    case "code":
      return (
        <code class="rounded-md bg-well px-1.5 py-0.5 font-mono text-[0.9em]">{node.text}</code>
      );
    case "link":
      return (
        <a
          href={node.url}
          target="_blank"
          rel="noopener noreferrer"
          class="font-semibold text-leaf underline-offset-2 hover:underline"
        >
          {inlineElements(node.children)}
        </a>
      );
  }
}

const inlineElements = (nodes: Inline[]) => <For each={nodes}>{(node) => inlineElement(node)}</For>;

function blockElement(block: Block): JSX.Element {
  switch (block.kind) {
    case "paragraph":
      return (
        <p>
          <For each={block.lines}>
            {(line, index) => (
              <>
                <Show when={index() > 0}>
                  <br />
                </Show>
                {inlineElements(line)}
              </>
            )}
          </For>
        </p>
      );
    case "heading":
      return block.level === 1 ? (
        <h3 class={[headingClass, "text-[23px]"]}>{inlineElements(block.children)}</h3>
      ) : block.level === 2 ? (
        <h4 class={[headingClass, "text-[20px]"]}>{inlineElements(block.children)}</h4>
      ) : (
        <h5 class={[headingClass, "text-[17px]"]}>{inlineElements(block.children)}</h5>
      );
    case "list": {
      const items = (
        <For each={block.items}>{(item) => <li class="pl-1">{inlineElements(item)}</li>}</For>
      );
      return block.start === null ? (
        <ul class="flex list-disc flex-col gap-1 pl-6">{items}</ul>
      ) : (
        <ol start={block.start} class="flex list-decimal flex-col gap-1 pl-7">
          {items}
        </ol>
      );
    }
  }
}

export default function Markdown(props: { text: string; class?: string }) {
  const blocks = createMemo(() => parseMarkdown(props.text));

  return (
    <div class={["flex flex-col gap-3 wrap-anywhere", props.class]}>
      <For each={blocks()}>{(block) => blockElement(block)}</For>
    </div>
  );
}
