import { type Mark, type Node as DocNode, Schema } from "prosemirror-model";

import {
  type Resolved,
  sizePx,
  styleOfLetters,
  type TextSize,
  type TextStyle,
  textLetters,
} from "../../shared/lib/textStyle";

/**
 * The document a shape's text is edited as (#281): one block per line, so a
 * name's line breaks and a compartment's rows are the same thing — a
 * compartment's row is a line. Bold, italic, strikethrough and a size are
 * marks (#282); a size mark carries the px it is drawn at, worked out from
 * the text's own size when the mark is made.
 */
export const textSchema = new Schema({
  nodes: {
    doc: { content: "line+" },
    line: {
      content: "text*",
      parseDOM: [{ tag: "div" }, { tag: "p" }],
      toDOM: () => ["div", 0],
    },
    text: {},
  },
  marks: {
    bold: { toDOM: () => ["span", { style: "font-weight: 700" }, 0] },
    italic: { toDOM: () => ["span", { style: "font-style: italic" }, 0] },
    strike: { toDOM: () => ["span", { style: "text-decoration: line-through" }, 0] },
    size: {
      attrs: { size: {}, px: {} },
      toDOM: (mark) => ["span", { style: `font-size: ${mark.attrs.px}px` }, 0],
    },
  },
});

/** the marks a letter draws with — no size mark is the text's own size */
export const letterMarks = (l: Resolved, m: number): Mark[] => {
  const marks: Mark[] = [];
  if (l.bold) marks.push(textSchema.marks.bold.create());
  if (l.italic) marks.push(textSchema.marks.italic.create());
  if (l.strike) marks.push(textSchema.marks.strike.create());
  if (l.size !== "M") marks.push(sizeMark(l.size, m));
  return marks;
};

export const sizeMark = (size: TextSize, m: number): Mark =>
  textSchema.marks.size.create({ size, px: sizePx(size, m) });

/**
 * `text` as a document, one block per line — an empty text is one empty
 * block. With a style, each run of letters that share their marks is one
 * marked text node; `m` is the text's own size, for the size marks' px.
 */
export const textToDoc = (text: string, style?: TextStyle, m = 12): DocNode => {
  if (!style) {
    return textSchema.node(
      "doc",
      null,
      text
        .split("\n")
        .map((line) => textSchema.node("line", null, line ? [textSchema.text(line)] : [])),
    );
  }
  const letters = textLetters(text, style);
  const lines: DocNode[] = [];
  let at = 0;
  for (const line of text.split("\n")) {
    const nodes: DocNode[] = [];
    let i = 0;
    while (i < line.length) {
      const first = letters[at + i];
      let j = i + 1;
      while (j < line.length && sameLetter(letters[at + j], first)) j++;
      nodes.push(textSchema.text(line.slice(i, j), first ? letterMarks(first, m) : []));
      i = j;
    }
    lines.push(textSchema.node("line", null, nodes));
    at += line.length + 1;
  }
  return textSchema.node("doc", null, lines);
};

const sameLetter = (a: Resolved | undefined, b: Resolved | undefined): boolean =>
  a !== undefined &&
  b !== undefined &&
  a.bold === b.bold &&
  a.italic === b.italic &&
  a.strike === b.strike &&
  a.size === b.size;

/** a text node's marks as a letter's */
export const resolvedOf = (marks: readonly Mark[]): Resolved => ({
  bold: marks.some((mk) => mk.type.name === "bold"),
  italic: marks.some((mk) => mk.type.name === "italic"),
  strike: marks.some((mk) => mk.type.name === "strike"),
  size: (marks.find((mk) => mk.type.name === "size")?.attrs.size as TextSize | undefined) ?? "M",
});

/**
 * The document's marks as a style for its text. A line break is a letter of
 * the stored string too, but nothing is drawn for it: for each mark it takes
 * what every other letter shares, or else what the text opened with (`hint`),
 * so it neither splits a whole-text style nor stretches a span.
 */
export const docToStyle = (doc: DocNode, hint: TextStyle | undefined): TextStyle | undefined => {
  const letters: Resolved[] = [];
  const breaks: number[] = [];
  doc.forEach((line, _offset, index) => {
    if (index > 0) {
      breaks.push(letters.length);
      letters.push({ bold: false, italic: false, strike: false, size: "M" });
    }
    line.forEach((node) => {
      const r = resolvedOf(node.marks);
      for (let k = 0; k < (node.text ?? "").length; k++) letters.push({ ...r });
    });
  });
  if (breaks.length > 0) {
    const text = docToText(doc);
    const real = letters.filter((_, k) => !breaks.includes(k));
    const opened = textLetters(text, hint);
    for (const b of breaks) {
      const base = opened[b] ?? letters[b];
      if (!base) continue;
      const shared = <K extends keyof Resolved>(key: K): Resolved[K] => {
        const first = real[0]?.[key];
        return first !== undefined && real.every((l) => l[key] === first) ? first : base[key];
      };
      letters[b] = {
        bold: shared("bold"),
        italic: shared("italic"),
        strike: shared("strike"),
        size: shared("size"),
      };
    }
  }
  return styleOfLetters(docToText(doc), letters, hint);
};

/** the document back as text, its blocks joined by line breaks */
export const docToText = (doc: DocNode): string => {
  const lines: string[] = [];
  doc.forEach((line) => {
    lines.push(line.textContent);
  });
  return lines.join("\n");
};

/**
 * The document position of `offset` in the text (UTF-16 units, as the stored
 * string counts them). A line break is the step between two blocks; past the
 * end, the end of the last block.
 */
export const textOffsetToPos = (doc: DocNode, offset: number): number => {
  let rest = Math.max(0, offset);
  let pos = 0;
  let end = 1;
  for (let i = 0; i < doc.childCount; i++) {
    const line = doc.child(i);
    if (rest <= line.content.size) return pos + 1 + rest;
    rest -= line.content.size + 1;
    end = pos + 1 + line.content.size;
    pos += line.nodeSize;
  }
  return end;
};
