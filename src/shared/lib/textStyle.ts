/**
 * Styled diagram text (#282). A text stays the plain string it always was;
 * its styles sit beside it in two layers — marks for the whole text (what the
 * Text menu, the right-click menu and the remembered size set) and word spans
 * laid over them (what the text bar sets on a selection). No style at all is
 * the text as every older file draws it.
 *
 * Span offsets are UTF-16 positions in the stored string; a field kept as rows
 * (a class's attributes and methods, an entity's fields) is its rows joined
 * with "\n".
 */
import type { ShapeKind } from "./types";

export const TEXT_STEPS = ["S", "M", "L", "XL"] as const;
export type TextStep = (typeof TEXT_STEPS)[number];
/** a step from the text's own default, or px */
export type TextSize = TextStep | number;
export const TEXT_PX_MIN = 8;
export const TEXT_PX_MAX = 96;

export interface TextMarks {
  bold?: boolean;
  italic?: boolean;
  strike?: boolean;
  size?: TextSize;
}
export interface TextSpan extends TextMarks {
  from: number;
  to: number;
}
export interface TextStyle extends TextMarks {
  spans?: TextSpan[];
}

/** a shape's texts that take styles — a badge and a stereotype are fixed tags (#282 E1) */
export type NodeStyledPart = "label" | "description" | "attributes" | "methods" | "columns";
export type EdgeStyledPart = "label" | "labelStart" | "labelEnd";
export type NodeTextStyles = Partial<Record<NodeStyledPart, TextStyle>>;
export type EdgeTextStyles = Partial<Record<EdgeStyledPart, TextStyle>>;
export const NODE_STYLED_PARTS: readonly NodeStyledPart[] = [
  "label",
  "description",
  "attributes",
  "methods",
  "columns",
];
export const EDGE_STYLED_PARTS: readonly EdgeStyledPart[] = ["label", "labelStart", "labelEnd"];

/** the kinds of text a diagram remembers its last size for — new shapes and lines take it */
export type TextKind = "name" | "description" | "row" | "lineLabel";
export const TEXT_KINDS: readonly TextKind[] = ["name", "description", "row", "lineLabel"];
/** a diagram's remembered sizes, one per kind of text — a kind left out is at its own size */
export type TextSizes = Partial<Record<TextKind, TextSize>>;

const MARK_KEYS = ["bold", "italic", "strike", "size"] as const;
type MarkKey = (typeof MARK_KEYS)[number];

/** a letter's marks, whole and span together — `size` "M" is the text's own size */
export interface Resolved {
  bold: boolean;
  italic: boolean;
  strike: boolean;
  size: TextSize;
}

// ── sizes ─────────────────────────────────────────────────────────────────────

/**
 * The text's own size, its M: what it is drawn at with no size set.
 * An edge's labels are all 11.
 */
export const defaultTextPx = (shape: ShapeKind | "edge", part: string): number => {
  if (shape === "edge") return 11;
  switch (part) {
    case "label":
      return shape === "text" ? 13 : shape === "fragment" ? 11 : 12;
    case "description":
      return 11;
    default:
      return 11.5;
  }
};

export const textKind = (owner: "node" | "edge", part: string): TextKind =>
  owner === "edge"
    ? "lineLabel"
    : part === "label"
      ? "name"
      : part === "description"
        ? "description"
        : "row";

/** a size as a file or an agent gave it, made sound: a step, or whole px within 8–96 */
export const normalizeTextSize = (size: unknown): TextSize | undefined => {
  if (typeof size === "string")
    return (TEXT_STEPS as readonly string[]).includes(size) ? (size as TextStep) : undefined;
  if (typeof size !== "number" || !Number.isFinite(size)) return undefined;
  return Math.min(TEXT_PX_MAX, Math.max(TEXT_PX_MIN, Math.round(size)));
};

/** px for a size, from the text's M: S = M−2, L = M×4/3 rounded, XL = M×2 (#274 D4) */
export const sizePx = (size: TextSize | undefined, m: number): number => {
  switch (size) {
    case undefined:
    case "M":
      return m;
    case "S":
      return m - 2;
    case "L":
      return Math.round((m * 4) / 3);
    case "XL":
      return m * 2;
    default:
      return size;
  }
};

/** the step a size is drawn at — undefined for px between the steps */
export const stepOf = (size: TextSize | undefined, m: number): TextStep | undefined => {
  const px = sizePx(size, m);
  return TEXT_STEPS.find((step) => sizePx(step, m) === px);
};

/** A+: the next step up from where the text is; at XL or above it, unchanged */
export const stepUp = (size: TextSize | undefined, m: number): TextSize => {
  const px = sizePx(size, m);
  return TEXT_STEPS.find((step) => sizePx(step, m) > px) ?? size ?? "M";
};

/** A−: the next step down; at S or below it, unchanged */
export const stepDown = (size: TextSize | undefined, m: number): TextSize => {
  const px = sizePx(size, m);
  return [...TEXT_STEPS].reverse().find((step) => sizePx(step, m) < px) ?? size ?? "M";
};

// ── letters ───────────────────────────────────────────────────────────────────

const PLAIN: Resolved = { bold: false, italic: false, strike: false, size: "M" };

const marksOf = (raw: unknown): TextMarks => {
  if (typeof raw !== "object" || raw === null) return {};
  const r = raw as Record<string, unknown>;
  const out: TextMarks = {};
  for (const key of ["bold", "italic", "strike"] as const) {
    if (typeof r[key] === "boolean") out[key] = r[key];
  }
  const size = normalizeTextSize(r.size);
  if (size !== undefined) out.size = size;
  return out;
};

const resolve = (whole: TextMarks): Resolved => ({
  bold: whole.bold === true,
  italic: whole.italic === true,
  strike: whole.strike === true,
  size: whole.size ?? "M",
});

/** every letter's marks, spans laid over the whole in order (a later span wins) */
const lettersOf = (length: number, whole: TextMarks, spans: TextSpan[]): Resolved[] => {
  const base = resolve(whole);
  const letters = Array.from({ length }, () => ({ ...base }));
  for (const span of spans) {
    for (let i = Math.max(0, span.from); i < Math.min(length, span.to); i++) {
      const letter = letters[i];
      if (!letter) continue;
      for (const key of MARK_KEYS) {
        const value = span[key];
        if (value !== undefined) (letter as Record<MarkKey, unknown>)[key] = value;
      }
    }
  }
  return letters;
};

/**
 * Letters back to the two layers: a mark every letter shares is the whole
 * text's; otherwise the whole keeps what it had (`hint`) and spans say where
 * the letters differ from it. Touching spans that say the same are one.
 */
const fromLetters = (letters: Resolved[], hint: TextMarks): TextStyle | undefined => {
  const whole = resolve(hint);
  const first = letters[0];
  if (first) {
    for (const key of MARK_KEYS) {
      if (letters.every((l) => l[key] === first[key])) {
        (whole as Record<MarkKey, unknown>)[key] = first[key];
      }
    }
  }
  const spans: TextSpan[] = [];
  letters.forEach((letter, i) => {
    const marks: TextMarks = {};
    for (const key of MARK_KEYS) {
      if (letter[key] !== whole[key]) (marks as Record<MarkKey, unknown>)[key] = letter[key];
    }
    if (Object.keys(marks).length === 0) return;
    const last = spans[spans.length - 1];
    if (last && last.to === i && sameMarks(last, marks)) last.to = i + 1;
    else spans.push({ from: i, to: i + 1, ...marks });
  });
  const style: TextStyle = {};
  if (whole.bold) style.bold = true;
  if (whole.italic) style.italic = true;
  if (whole.strike) style.strike = true;
  if (whole.size !== "M") style.size = whole.size;
  if (spans.length > 0) style.spans = spans;
  return Object.keys(style).length > 0 ? style : undefined;
};

const sameMarks = (a: TextMarks, b: TextMarks): boolean =>
  MARK_KEYS.every((key) => a[key] === b[key]);

/** the whole marks and sound spans of a style as a file or an agent gave it */
const parts = (text: string, style: unknown): { whole: TextMarks; spans: TextSpan[] } => {
  if (typeof style !== "object" || style === null) return { whole: {}, spans: [] };
  const whole = marksOf(style);
  const raw = (style as { spans?: unknown }).spans;
  const spans: TextSpan[] = [];
  if (Array.isArray(raw)) {
    // a bound on what a file makes the canvas lay out, as the bridge has (`MAX_TEXT_SPANS`)
    for (const s of raw.slice(0, MAX_TEXT_SPANS)) {
      if (typeof s !== "object" || s === null) continue;
      const { from, to } = s as { from?: unknown; to?: unknown };
      if (typeof from !== "number" || typeof to !== "number") continue;
      if (!Number.isFinite(from) || !Number.isFinite(to)) continue;
      const a = Math.max(0, Math.min(text.length, Math.round(from)));
      const b = Math.max(0, Math.min(text.length, Math.round(to)));
      const marks = marksOf(s);
      if (a < b && Object.keys(marks).length > 0) spans.push({ from: a, to: b, ...marks });
    }
  }
  return { whole, spans };
};

/**
 * A style made sound for its text: spans cut to it, empty and unknown ones
 * dropped, overlapping ones laid flat, touching ones joined, what the whole
 * already says left out. Nothing left is undefined — no style.
 */
export const normalizeTextStyle = (text: string, style: unknown): TextStyle | undefined => {
  const { whole, spans } = parts(text, style);
  return fromLetters(lettersOf(text.length, whole, spans), whole);
};

/** every letter's marks, whole and spans together — what an editor shows letter by letter */
export const textLetters = (text: string, style: TextStyle | undefined): Resolved[] => {
  const { whole, spans } = parts(text, style);
  return lettersOf(text.length, whole, spans);
};

/**
 * An editor's letters back to a style. `hint` is the style the text opened
 * with: what every letter shares becomes the whole text's, and an empty text
 * keeps the hint's whole marks (a size set before anything was typed).
 */
export const styleOfLetters = (
  text: string,
  letters: Resolved[],
  hint: TextStyle | undefined,
): TextStyle | undefined => {
  const { whole } = parts(text, hint);
  return fromLetters(letters.slice(0, text.length), whole);
};

/**
 * A style moved onto a cleaned copy of its text — the store trims ends and
 * drops blank rows, so letters can only go missing: each kept letter keeps
 * its marks (matched in order), and the result is sound for `to`.
 */
export const remapTextStyle = (
  from: string,
  to: string,
  style: TextStyle | undefined,
): TextStyle | undefined => {
  if (from === to || !style) return normalizeTextStyle(to, style);
  const letters = textLetters(from, style);
  const kept: Resolved[] = [];
  let i = 0;
  for (const ch of to) {
    for (let k = 0; k < ch.length; k++) {
      const want = ch[k];
      // cleaning turns any run of white space (a tab, a no-break space) into one space
      const matches = (c: string | undefined) =>
        c === want || (want === " " && c !== undefined && /\s/.test(c) && c !== "\n");
      while (i < from.length && !matches(from[i])) i++;
      kept.push(letters[i] ?? resolve(parts(from, style).whole));
      i++;
    }
  }
  return styleOfLetters(to, kept, style);
};

/** the text with `from`–`to` taken out, and its style with it — the letters after keep their marks */
export const removeTextRange = (
  text: string,
  style: TextStyle | undefined,
  from: number,
  to: number,
): { text: string; style: TextStyle | undefined } => {
  const letters = textLetters(text, style);
  const next = text.slice(0, from) + text.slice(to);
  return {
    text: next,
    style: styleOfLetters(next, [...letters.slice(0, from), ...letters.slice(to)], style),
  };
};

/** the marks every letter of a style's text starts from — what a letter typed into it takes */
export const wholeLetter = (text: string, style: TextStyle | undefined): Resolved =>
  resolve(parts(text, style).whole);

/** whether two styles draw a text the same — compared once made sound */
export const sameTextStyle = (
  text: string,
  a: TextStyle | undefined,
  b: TextStyle | undefined,
): boolean =>
  JSON.stringify(normalizeTextStyle(text, a) ?? null) ===
  JSON.stringify(normalizeTextStyle(text, b) ?? null);

// ── drawing ───────────────────────────────────────────────────────────────────

export interface TextRun {
  text: string;
  px: number;
  bold: boolean;
  italic: boolean;
  strike: boolean;
}
export interface TextRunLine {
  runs: TextRun[];
  /** the line's biggest letter — its height; an empty line is the whole text's size */
  px: number;
}

/** a text as lines of runs that share their marks — what the canvas and the SVG draw */
export const textRuns = (text: string, style: TextStyle | undefined, m: number): TextRunLine[] => {
  // no style: one plain run a line, as most texts are
  if (!style) {
    return text.split("\n").map((line) => ({
      runs: line ? [{ text: line, px: m, bold: false, italic: false, strike: false }] : [],
      px: m,
    }));
  }
  const { whole, spans } = parts(text, style);
  const letters = lettersOf(text.length, whole, spans);
  const wholePx = sizePx(whole.size, m);
  const lines: TextRunLine[] = [];
  let runs: TextRun[] = [];
  const endLine = () => {
    lines.push({ runs, px: runs.length ? Math.max(...runs.map((r) => r.px)) : wholePx });
    runs = [];
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i] ?? "";
    if (ch === "\n") {
      endLine();
      continue;
    }
    const l = letters[i] ?? PLAIN;
    const px = sizePx(l.size, m);
    const last = runs[runs.length - 1];
    if (
      last &&
      last.px === px &&
      last.bold === l.bold &&
      last.italic === l.italic &&
      last.strike === l.strike
    ) {
      last.text += ch;
    } else {
      runs.push({ text: ch, px, bold: l.bold, italic: l.italic, strike: l.strike });
    }
  }
  endLine();
  return lines;
};

// ── editing ───────────────────────────────────────────────────────────────────

/** marks given to `from`–`to` (the text bar on a selection); all of it is the whole text's */
export const applyMarks = (
  text: string,
  style: TextStyle | undefined,
  from: number,
  to: number,
  marks: TextMarks,
): TextStyle | undefined => {
  const { whole, spans } = parts(text, style);
  const letters = lettersOf(text.length, whole, spans);
  const given = marksOf(marks);
  for (let i = Math.max(0, from); i < Math.min(text.length, to); i++) {
    const letter = letters[i];
    if (letter) Object.assign(letter, given);
  }
  return fromLetters(letters, whole);
};

/** marks for the whole text (the Text menu, right-click, A− A+): the same mark leaves its spans */
export const setWholeMarks = (
  text: string,
  style: TextStyle | undefined,
  marks: TextMarks,
): TextStyle | undefined => {
  const { whole, spans } = parts(text, style);
  const given = marksOf(marks);
  const keys = Object.keys(given) as MarkKey[];
  const kept = spans.map((span) => {
    const next = { ...span };
    for (const key of keys) delete next[key];
    return next;
  });
  return normalizeTextStyle(text, { ...whole, ...given, spans: kept });
};

export interface MarksState {
  bold: boolean;
  italic: boolean;
  strike: boolean;
  /** the step or px every letter has, or "mixed" */
  size: TextSize | "mixed";
}

/**
 * What a range has, for the text bar's buttons: a mark is on when every
 * letter has it. A caret reads the letter before it, the first at the start.
 */
export const marksState = (
  text: string,
  style: TextStyle | undefined,
  from: number,
  to: number,
  m: number,
): MarksState => {
  const { whole, spans } = parts(text, style);
  const letters = lettersOf(text.length, whole, spans);
  // a line break is a letter of the string but draws nothing: it counts for no mark
  const inRange = letters.filter((_, i) => i >= from && i < to && text[i] !== "\n");
  const picked =
    inRange.length > 0 ? inRange : [letters[Math.max(0, from - 1)] ?? letters[0] ?? resolve(whole)];
  const all = (key: "bold" | "italic" | "strike") => picked.every((l) => l[key]);
  const pxs = new Set(picked.map((l) => sizePx(l.size, m)));
  const size = picked[0]?.size ?? "M";
  return {
    bold: all("bold"),
    italic: all("italic"),
    strike: all("strike"),
    size: pxs.size > 1 ? "mixed" : (stepOf(size, m) ?? sizePx(size, m)),
  };
};

// ── the bridge ────────────────────────────────────────────────────────────────

const SIZE_ERROR = "must be S, M, L, XL or a whole number 8–96";
const validSize = (v: unknown): boolean =>
  (typeof v === "string" && (TEXT_STEPS as readonly string[]).includes(v)) ||
  (typeof v === "number" && Number.isInteger(v) && v >= TEXT_PX_MIN && v <= TEXT_PX_MAX);

/** more spans than any text needs — a bound on what one request makes the canvas lay out */
export const MAX_TEXT_SPANS = 500;

/** a px typed in a field: a number within 8–96, made whole — none for an empty or other entry */
export const parsePx = (value: string): number | undefined => {
  const n = Number(value.trim());
  if (value.trim() === "" || !Number.isFinite(n)) return undefined;
  const size = normalizeTextSize(n);
  return typeof size === "number" ? size : undefined;
};

const markErrors = (key: string, value: unknown, path: string): string[] => {
  if (key === "bold" || key === "italic" || key === "strike") {
    return typeof value === "boolean" ? [] : [`${path}.${key} must be a boolean`];
  }
  if (key === "size") return validSize(value) ? [] : [`${path}.size ${SIZE_ERROR}`];
  return [];
};

/** what is wrong with a style an agent sent — empty when it is sound */
export const textStyleErrors = (value: unknown, path: string): string[] => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return [`${path} must be an object`];
  }
  const errors: string[] = [];
  for (const [key, v] of Object.entries(value)) {
    if ((MARK_KEYS as readonly string[]).includes(key)) {
      errors.push(...markErrors(key, v, path));
    } else if (key === "spans") {
      if (!Array.isArray(v)) {
        errors.push(`${path}.spans must be an array`);
        continue;
      }
      if (v.length > MAX_TEXT_SPANS) {
        errors.push(`${path}.spans has more than ${MAX_TEXT_SPANS} spans`);
        continue;
      }
      v.forEach((span, i) => {
        const at = `${path}.spans[${i}]`;
        if (typeof span !== "object" || span === null || Array.isArray(span)) {
          errors.push(`${at} must be an object`);
          return;
        }
        for (const [k, sv] of Object.entries(span)) {
          if (k === "from" || k === "to") {
            if (!Number.isInteger(sv) || (sv as number) < 0) {
              errors.push(`${at}.${k} must be a whole number ≥ 0`);
            }
          } else if ((MARK_KEYS as readonly string[]).includes(k)) {
            errors.push(...markErrors(k, sv, at));
          } else {
            errors.push(`${at}.${k} is not a span field (from, to, bold, italic, strike, size)`);
          }
        }
        for (const k of ["from", "to"] as const) {
          if (!(k in span)) errors.push(`${at}.${k} is required`);
        }
      });
    } else {
      errors.push(`${path}.${key} is not a text style field (bold, italic, strike, size, spans)`);
    }
  }
  return errors;
};
