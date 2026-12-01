import { normalizeTextStyle, type TextSpan, type TextStyle } from "../../../shared/lib/textStyle";
import { decodeText } from "./mermaidText";

interface Cell {
  ch: string;
  /** a delimiter a match has used up — no longer text */
  gone: boolean;
  strong: number;
  em: number;
}

/** a delimiter run: `cells[lo, hi)` is what is left of it */
interface Run {
  char: string;
  length: number;
  lo: number;
  hi: number;
  opens: boolean;
  closes: boolean;
  active: boolean;
}

const SPACE = /\s/u;
const PUNCTUATION = /[\p{P}\p{S}]/u;
const ASCII_PUNCTUATION = /^[!-/:-@[-`{-~]$/;
/** an HTML tag or `<br>`, taken whole — nothing in it is a mark */
const TAG = /^<\/?[a-z][^<>]*>/i;

const kindOf = (ch: string | undefined): "space" | "punct" | "other" =>
  ch === undefined || SPACE.test(ch) ? "space" : PUNCTUATION.test(ch) ? "punct" : "other";

/** the text as cells, and the runs of `*` and `_` that may open or close a mark */
const scan = (raw: string): { cells: Cell[]; runs: Run[] } => {
  const chars = Array.from(raw);
  const cells: Cell[] = [];
  const runs: Run[] = [];
  const text = (ch: string) => cells.push({ ch, gone: false, strong: 0, em: 0 });
  let i = 0;
  while (i < chars.length) {
    const ch = chars[i]!;
    const next = chars[i + 1];
    if (ch === "\\" && next !== undefined && ASCII_PUNCTUATION.test(next)) {
      text(next);
      i += 2;
      continue;
    }
    if (ch === "<") {
      const tag = TAG.exec(chars.slice(i).join(""))?.[0];
      if (tag) {
        const length = Array.from(tag).length;
        for (const c of chars.slice(i, i + length)) text(c);
        i += length;
        continue;
      }
    }
    if (ch !== "*" && ch !== "_") {
      text(ch);
      i++;
      continue;
    }
    let end = i;
    while (chars[end] === ch) end++;
    const before = kindOf(chars[i - 1]);
    const after = kindOf(chars[end]);
    const left = after !== "space" && (after !== "punct" || before !== "other");
    const right = before !== "space" && (before !== "punct" || after !== "other");
    const lo = cells.length;
    for (let k = i; k < end; k++) text(ch);
    runs.push({
      char: ch,
      length: end - i,
      lo,
      hi: cells.length,
      // `_` does not open or close inside a word
      opens: ch === "*" ? left : left && (!right || before === "punct"),
      closes: ch === "*" ? right : right && (!left || after === "punct"),
      active: true,
    });
    i = end;
  }
  return { cells, runs };
};

/** CommonMark's "rule of 3": a run that can do both may not pair to a multiple of 3 */
const pairs = (opener: Run, closer: Run): boolean =>
  !(
    (opener.closes || closer.opens) &&
    (opener.length + closer.length) % 3 === 0 &&
    !(opener.length % 3 === 0 && closer.length % 3 === 0)
  );

/** CommonMark's emphasis pass: each closer takes the nearest opener it pairs with */
const match = (cells: Cell[], runs: Run[]) => {
  runs.forEach((closer, c) => {
    if (!closer.closes) return;
    while (closer.hi > closer.lo) {
      let o = c - 1;
      for (; o >= 0; o--) {
        const r = runs[o]!;
        if (r.active && r.opens && r.char === closer.char && r.hi > r.lo && pairs(r, closer)) break;
      }
      if (o < 0) break;
      const opener = runs[o]!;
      const use = opener.hi - opener.lo >= 2 && closer.hi - closer.lo >= 2 ? 2 : 1;
      opener.hi -= use;
      for (let k = opener.hi; k < opener.hi + use; k++) cells[k]!.gone = true;
      for (let k = closer.lo; k < closer.lo + use; k++) cells[k]!.gone = true;
      for (let k = opener.hi + use; k < closer.lo; k++) {
        if (use === 2) cells[k]!.strong++;
        else cells[k]!.em++;
      }
      closer.lo += use;
      // what lay between them can no longer pair across this match
      for (let k = o + 1; k < c; k++) runs[k]!.active = false;
    }
    if (closer.hi > closer.lo && !closer.opens) closer.active = false;
  });
};

export interface StyledLabel {
  text: string;
  style?: TextStyle;
}

/**
 * A Mermaid Markdown string (`"`…`"`) as label text and its bold and italic
 * (#282). Mermaid's flowchart db hands the string back as written —
 * `**Payments** service`, entities still in its sentinels — and draws it
 * through a Markdown reader, so the marks are read the way CommonMark reads
 * emphasis: `*` or `_` once is italic, twice bold; a backslash escapes; a mark
 * opens only before a letter and closes only after one (so `snake_case` and
 * `a * b` are text); a mark that never closes is text. Everything else Mermaid
 * draws as written (links, `~~`), and so this keeps it as text.
 */
export const decodeMarkdownLabel = (raw: string | undefined): StyledLabel => {
  const { cells, runs } = scan(raw ?? "");
  match(cells, runs);
  // the cells left, in stretches that share their marks, each decoded on its own
  let text = "";
  const spans: TextSpan[] = [];
  let piece = "";
  let bold = false;
  let italic = false;
  const flush = () => {
    const decoded = decodeText(piece);
    if ((bold || italic) && decoded) {
      spans.push({
        from: text.length,
        to: text.length + decoded.length,
        ...(bold ? { bold } : {}),
        ...(italic ? { italic } : {}),
      });
    }
    text += decoded;
    piece = "";
  };
  for (const cell of cells) {
    if (cell.gone) continue;
    if (cell.strong > 0 !== bold || cell.em > 0 !== italic) {
      flush();
      bold = cell.strong > 0;
      italic = cell.em > 0;
    }
    piece += cell.ch;
  }
  flush();
  const lead = text.length - text.trimStart().length;
  const trimmed = text.trim();
  const style = normalizeTextStyle(trimmed, {
    spans: spans.map((s) => ({ ...s, from: s.from - lead, to: s.to - lead })),
  });
  return style ? { text: trimmed, style } : { text: trimmed };
};
