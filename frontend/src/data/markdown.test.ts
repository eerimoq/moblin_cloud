import { describe, expect, it } from "vitest";
import { parseInline, parseMarkdown } from "./markdown";

const text = (value: string) => ({ kind: "text", text: value });

const link = (url: string) => ({ kind: "link", url, children: [text(url)] });

describe("parseInline", () => {
  it("keeps plain text", () => {
    expect(parseInline("A day in Kyoto.")).toEqual([text("A day in Kyoto.")]);
  });

  it("finds bold, italic, struck and code", () => {
    expect(parseInline("**bold** *italic* _under_ ~~gone~~ `co*de`")).toEqual([
      { kind: "bold", children: [text("bold")] },
      text(" "),
      { kind: "italic", children: [text("italic")] },
      text(" "),
      { kind: "italic", children: [text("under")] },
      text(" "),
      { kind: "strike", children: [text("gone")] },
      text(" "),
      { kind: "code", text: "co*de" },
    ]);
  });

  it("nests bold and italic", () => {
    expect(parseInline("***both***")).toEqual([
      { kind: "bold", children: [{ kind: "italic", children: [text("both")] }] },
    ]);
    expect(parseInline("*a **b** c*")).toEqual([
      {
        kind: "italic",
        children: [text("a "), { kind: "bold", children: [text("b")] }, text(" c")],
      },
    ]);
  });

  it.each([
    "snake_case_name",
    "2 * 3 * 4",
    "**never closed",
    "a lone * and _",
    "an empty `` and ****",
  ])("leaves %s as it is", (value) => {
    expect(parseInline(value)).toEqual([text(value)]);
  });

  it("takes an escaped mark as text", () => {
    expect(parseInline("a\\*b\\*c \\[x](https://example.com)")).toEqual([
      text("a*b*c [x]("),
      link("https://example.com"),
      text(")"),
    ]);
  });

  it("links a web address without the punctuation after it", () => {
    expect(
      parseInline(
        "See https://example.com/a_b(c). Or (http://example.com/x), https://e.se/?q=1&b=2!",
      ),
    ).toEqual([
      text("See "),
      link("https://example.com/a_b(c)"),
      text(". Or ("),
      link("http://example.com/x"),
      text("), "),
      link("https://e.se/?q=1&b=2"),
      text("!"),
    ]);
  });

  it.each(["xhttps://example.com", "http://", "https:// example.com", "ftp://example.com"])(
    "does not link %s",
    (value) => {
      expect(parseInline(value)).toEqual([text(value)]);
    },
  );

  it("links a named link, with marks but no links in its name", () => {
    expect(parseInline("[the **best** https://a.se](https://example.com/a_(b))")).toEqual([
      {
        kind: "link",
        url: "https://example.com/a_(b)",
        children: [text("the "), { kind: "bold", children: [text("best")] }, text(" https://a.se")],
      },
    ]);
  });

  it.each(["[x](javascript:alert(1))", "[x](data:text/html,hi)", "[x](/account/)", "[](x)"])(
    "does not link %s",
    (value) => {
      expect(parseInline(value)).toEqual([text(value)]);
    },
  );

  it("links a web address inside marks", () => {
    expect(parseInline("**https://example.com** _https://example.com/a_b_")).toEqual([
      { kind: "bold", children: [link("https://example.com")] },
      text(" "),
      { kind: "italic", children: [link("https://example.com/a_b")] },
    ]);
  });
});

describe("parseMarkdown", () => {
  it("keeps the lines of a paragraph and splits paragraphs at empty lines", () => {
    expect(parseMarkdown("First\nsecond\n\n\n  third  ")).toEqual([
      { kind: "paragraph", lines: [[text("First")], [text("second")]] },
      { kind: "paragraph", lines: [[text("third")]] },
    ]);
  });

  it("finds headings", () => {
    expect(parseMarkdown("# One\n## Two\n### *Three*\n#### Four\n#Five")).toEqual([
      { kind: "heading", level: 1, children: [text("One")] },
      { kind: "heading", level: 2, children: [text("Two")] },
      { kind: "heading", level: 3, children: [{ kind: "italic", children: [text("Three")] }] },
      { kind: "paragraph", lines: [[text("#### Four")], [text("#Five")]] },
    ]);
  });

  it("finds bulleted and numbered lists", () => {
    expect(parseMarkdown("Bring:\n- water\n* **food**\n3. first\n4) second\n-not one")).toEqual([
      { kind: "paragraph", lines: [[text("Bring:")]] },
      {
        kind: "list",
        start: null,
        items: [[text("water")], [{ kind: "bold", children: [text("food")] }]],
      },
      { kind: "list", start: 3, items: [[text("first")], [text("second")]] },
      { kind: "paragraph", lines: [[text("-not one")]] },
    ]);
  });

  it("has nothing for an empty text", () => {
    expect(parseMarkdown(" \n\n")).toEqual([]);
  });
});
