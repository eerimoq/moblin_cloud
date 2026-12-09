export type Inline =
  | { kind: "text"; text: string }
  | { kind: "bold" | "italic" | "strike"; children: Inline[] }
  | { kind: "code"; text: string }
  | { kind: "link"; url: string; children: Inline[] };

export type Block =
  | { kind: "paragraph"; lines: Inline[][] }
  | { kind: "heading"; level: 1 | 2 | 3; children: Inline[] }
  | { kind: "list"; start: number | null; items: Inline[][] };

const delimiters = [
  { mark: "**", kind: "bold" },
  { mark: "~~", kind: "strike" },
  { mark: "*", kind: "italic" },
  { mark: "_", kind: "italic" },
] as const;

const isSpace = (character: string | undefined) => character === undefined || /\s/.test(character);

const isWord = (character: string | undefined) =>
  character !== undefined && /[\p{L}\p{N}]/u.test(character);

function webUrl(text: string): string | null {
  try {
    const url = new URL(text);
    return (url.protocol === "http:" || url.protocol === "https:") && url.hostname !== ""
      ? text
      : null;
  } catch {
    return null;
  }
}

function bareUrl(text: string): string | null {
  let found = /^https?:\/\/[^\s<>"]+/i.exec(text)?.[0];
  if (found === undefined) {
    return null;
  }
  for (;;) {
    const last = found[found.length - 1];
    const unopened = last === ")" && found.split(")").length > found.split("(").length;
    if (!unopened && !".,!?:;'*_~".includes(last)) {
      break;
    }
    found = found.slice(0, -1);
  }
  return webUrl(found);
}

function closing(text: string, from: number, mark: string): number {
  for (let index = from; index < text.length; index++) {
    if (text[index] === "\\") {
      index++;
    } else if (text[index] === "`") {
      const end = text.indexOf("`", index + 1);
      index = end === -1 ? index : end;
    } else if (text.startsWith(mark, index)) {
      if (mark.length === 1 && text[index + 1] === mark) {
        index++;
        continue;
      }
      let end = index;
      while (mark.length === 2 && text[end + 2] === mark[0]) {
        end++;
      }
      if (end > from && !isSpace(text[end - 1]) && (mark !== "_" || !isWord(text[end + 1]))) {
        return end;
      }
      index = end + mark.length - 1;
    }
  }
  return -1;
}

export function parseInline(text: string, links = true): Inline[] {
  const nodes: Inline[] = [];
  let plain = "";
  const push = (node: Inline) => {
    if (plain !== "") {
      nodes.push({ kind: "text", text: plain });
      plain = "";
    }
    nodes.push(node);
  };

  for (let index = 0; index < text.length;) {
    const character = text[index];
    const rest = text.slice(index);
    if (character === "\\" && /[!-/:-@[-`{-~]/.test(text[index + 1] ?? "")) {
      plain += text[index + 1];
      index += 2;
      continue;
    }
    if (character === "`") {
      const end = text.indexOf("`", index + 1);
      if (end > index + 1) {
        push({ kind: "code", text: text.slice(index + 1, end) });
        index = end + 1;
        continue;
      }
    }
    if (links && character === "[") {
      const found = /^\[([^\]]+)\]\(((?:[^\s()]|\([^\s()]*\))+)\)/.exec(rest);
      const url = found && webUrl(found[2]);
      if (found && url) {
        push({ kind: "link", url, children: parseInline(found[1], false) });
        index += found[0].length;
        continue;
      }
    }
    if (links && (character === "h" || character === "H") && !isWord(text[index - 1])) {
      const url = bareUrl(rest);
      if (url) {
        push({ kind: "link", url, children: [{ kind: "text", text: url }] });
        index += url.length;
        continue;
      }
    }
    const delimiter = delimiters.find(({ mark }) => rest.startsWith(mark));
    if (
      delimiter &&
      !isSpace(text[index + delimiter.mark.length]) &&
      (delimiter.mark !== "_" || !isWord(text[index - 1]))
    ) {
      const start = index + delimiter.mark.length;
      const end = closing(text, start, delimiter.mark);
      if (end !== -1) {
        push({ kind: delimiter.kind, children: parseInline(text.slice(start, end), links) });
        index = end + delimiter.mark.length;
        continue;
      }
    }
    plain += character;
    index++;
  }
  if (plain !== "") {
    nodes.push({ kind: "text", text: plain });
  }
  return nodes;
}

export function parseMarkdown(text: string): Block[] {
  const blocks: Block[] = [];
  let open: Block | null = null;
  const add = (block: Block) => {
    blocks.push(block);
    open = block;
  };

  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const current = open as Block | null;
    if (line === "") {
      open = null;
      continue;
    }
    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    if (heading) {
      blocks.push({
        kind: "heading",
        level: heading[1].length as 1 | 2 | 3,
        children: parseInline(heading[2]),
      });
      open = null;
      continue;
    }
    const bullet = /^[-*]\s+(.+)$/.exec(line);
    const numbered = /^(\d{1,3})[.)]\s+(.+)$/.exec(line);
    if (bullet || numbered) {
      const item = parseInline(bullet ? bullet[1] : numbered![2]);
      if (current?.kind === "list" && (current.start === null) === (bullet !== null)) {
        current.items.push(item);
      } else {
        add({ kind: "list", start: numbered ? Number(numbered[1]) : null, items: [item] });
      }
      continue;
    }
    if (current?.kind === "paragraph") {
      current.lines.push(parseInline(line));
    } else {
      add({ kind: "paragraph", lines: [parseInline(line)] });
    }
  }
  return blocks;
}
