/**
 * Label widths and line breaks without a browser (#148).
 *
 * The app sets every diagram label in IBM Plex Mono, which is monospaced, so
 * Latin text measures by counting — the canvas (`font-mono` on the flow) and
 * the SVG export (`FONT_MONO`) keep that face while the interface around them
 * is Manrope (#216). Hangul, Han and kana are not in the font and fall
 * back to a system face; their advance was measured in the app's own font
 * stack (Chromium, 13px/600 and 11px/500 alike): 0.865em. Emoji measured 1em.
 * These are the numbers the canvas would produce, not a guess at them.
 */
import type { TextRun, TextRunLine } from "./textStyle";

const LATIN = 0.6;
const WIDE = 0.865;
const EMOJI = 1;

const isWide = (code: number): boolean =>
  (code >= 0x1100 && code <= 0x11ff) || // Hangul Jamo
  (code >= 0x2e80 && code <= 0x303e) || // CJK radicals, punctuation
  (code >= 0x3040 && code <= 0x30ff) || // kana
  (code >= 0x3130 && code <= 0x318f) || // Hangul compatibility Jamo
  (code >= 0x3400 && code <= 0x9fff) || // CJK ideographs
  (code >= 0xac00 && code <= 0xd7af) || // Hangul syllables
  (code >= 0xf900 && code <= 0xfaff) || // CJK compatibility
  (code >= 0xfe30 && code <= 0xfe4f) ||
  (code >= 0xff00 && code <= 0xff60) || // fullwidth forms
  (code >= 0xffe0 && code <= 0xffe6);

const isEmoji = (ch: string): boolean => /\p{Extended_Pictographic}/u.test(ch);

/** advance of one character, in em */
export const advance = (ch: string): number => {
  const code = ch.codePointAt(0) ?? 0;
  if (isWide(code)) return WIDE;
  if (isEmoji(ch)) return EMOJI;
  return LATIN;
};

const segmenter =
  typeof Intl !== "undefined" && "Segmenter" in Intl
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : null;

/**
 * What the eye sees as one character. A family emoji is five code points
 * (three people joined by ZWJ) and a red heart is two (the heart and VS16);
 * counted per code point they measured 4.2em and 1.6em for one glyph each
 * (#152). Without `Intl.Segmenter` (WebKit before macOS 11.3) it falls
 * back to code points. A project's badge letter is the first of these (#236).
 */
export const graphemes = (text: string): string[] =>
  segmenter ? Array.from(segmenter.segment(text), (s) => s.segment) : Array.from(text);

const clusterAdvance = (cluster: string): number => {
  if (isEmoji(cluster)) return EMOJI;
  let em = 0;
  for (const ch of cluster) em += advance(ch);
  return em;
};

export const textWidth = (text: string, fontSize: number): number => {
  let em = 0;
  for (const cluster of graphemes(text)) em += clusterAdvance(cluster);
  return em * fontSize;
};

/** a place a line may break *before*: after a space, or between two wide characters */
const tokens = (paragraph: string): string[] => {
  const out: string[] = [];
  let current = "";
  let prevWide = false;
  for (const ch of graphemes(paragraph)) {
    const wide = isWide(ch.codePointAt(0) ?? 0);
    if (current && (wide || prevWide) && !current.endsWith(" ")) {
      out.push(current);
      current = "";
    }
    current += ch;
    if (ch === " ") {
      out.push(current);
      current = "";
    }
    prevWide = wide;
  }
  if (current) out.push(current);
  return out;
};

/**
 * Greedy line breaking the way the canvas label does it —
 * `white-space: pre-wrap; overflow-wrap: break-word`: newlines are lines, a
 * line breaks at spaces (and between CJK characters), and a word longer than
 * the line breaks inside itself. Trailing spaces hang, as in CSS.
 */
export const wrapText = (text: string, maxWidth: number, fontSize: number): string[] => {
  if (text === "") return [];
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    const fits = (s: string) => textWidth(s.trimEnd(), fontSize) <= maxWidth + 0.01;
    for (const token of tokens(paragraph)) {
      if (fits(line + token)) {
        line += token;
        continue;
      }
      if (line) {
        lines.push(line.trimEnd());
        line = "";
      }
      if (fits(token)) {
        line = token;
        continue;
      }
      // a single token wider than the line: break it by character
      for (const ch of graphemes(token)) {
        if (line && !fits(line + ch)) {
          lines.push(line.trimEnd());
          line = "";
        }
        line += ch;
      }
    }
    lines.push(line.trimEnd());
  }
  return lines;
};

/** one line, cut with an ellipsis so it fits — `text-overflow: ellipsis` */
export const ellipsize = (text: string, maxWidth: number, fontSize: number): string => {
  if (textWidth(text, fontSize) <= maxWidth) return text;
  const ellipsis = "…";
  let out = "";
  for (const ch of graphemes(text)) {
    if (textWidth(out + ch + ellipsis, fontSize) > maxWidth) break;
    out += ch;
  }
  return out + ellipsis;
};

/** one character of a styled line, with the run it came from */
interface Cell {
  ch: string;
  px: number;
  run: number;
}

const cellsWidth = (cells: Cell[]): number => {
  let end = cells.length;
  // trailing spaces hang, as in wrapText
  while (end > 0 && cells[end - 1]?.ch === " ") end--;
  let w = 0;
  for (let i = 0; i < end; i++) {
    const c = cells[i];
    if (c) w += clusterAdvance(c.ch) * c.px;
  }
  return w;
};

/** wrapText's break points over styled characters: after a space, between wide characters */
const cellTokens = (cells: Cell[]): Cell[][] => {
  const out: Cell[][] = [];
  let current: Cell[] = [];
  let prevWide = false;
  for (const cell of cells) {
    const wide = isWide(cell.ch.codePointAt(0) ?? 0);
    if (current.length && (wide || prevWide) && current[current.length - 1]?.ch !== " ") {
      out.push(current);
      current = [];
    }
    current.push(cell);
    if (cell.ch === " ") {
      out.push(current);
      current = [];
    }
    prevWide = wide;
  }
  if (current.length) out.push(current);
  return out;
};

/**
 * `wrapText` for styled text (#282): the same greedy breaks, each letter
 * measured at its own size. A line comes back as the runs it holds and is as
 * tall as its biggest letter; an unstyled text breaks exactly as `wrapText`.
 */
export const wrapRuns = (lines: TextRunLine[], maxWidth: number): TextRunLine[] => {
  if (lines.length === 1 && lines[0]?.runs.length === 0) return [];
  const out: TextRunLine[] = [];
  for (const line of lines) {
    const marks: TextRun[] = line.runs;
    const cells: Cell[] = [];
    marks.forEach((r, run) => {
      for (const ch of graphemes(r.text)) cells.push({ ch, px: r.px, run });
    });
    const emit = (row: Cell[]) => {
      let end = row.length;
      while (end > 0 && row[end - 1]?.ch === " ") end--;
      const runs: TextRun[] = [];
      let lastRun = -1;
      for (const cell of row.slice(0, end)) {
        const source = marks[cell.run];
        const last = runs[runs.length - 1];
        if (!source) continue;
        if (last && lastRun === cell.run) {
          last.text += cell.ch;
        } else {
          runs.push({ ...source, text: cell.ch });
          lastRun = cell.run;
        }
      }
      out.push({ runs, px: runs.length ? Math.max(...runs.map((r) => r.px)) : line.px });
    };
    const fits = (row: Cell[]) => cellsWidth(row) <= maxWidth + 0.01;
    let row: Cell[] = [];
    for (const token of cellTokens(cells)) {
      if (fits([...row, ...token])) {
        row.push(...token);
        continue;
      }
      if (row.length) {
        emit(row);
        row = [];
      }
      if (fits(token)) {
        row = [...token];
        continue;
      }
      // a single token wider than the line: break it by character
      for (const cell of token) {
        if (row.length && !fits([...row, cell])) {
          emit(row);
          row = [];
        }
        row.push(cell);
      }
    }
    emit(row);
  }
  return out;
};

// ── styled runs (#282) ────────────────────────────────────────────────────────

/** a run of letters that share their marks, drawn at its own size */
const sameMarks = (a: TextRun, b: TextRun): boolean =>
  a.px === b.px && a.bold === b.bold && a.italic === b.italic && a.strike === b.strike;

/** the width of styled runs, each letter at its run's size */
export const runsWidth = (runs: TextRun[]): number => {
  let w = 0;
  for (const run of runs) w += textWidth(run.text, run.px);
  return w;
};

/** the words a line of runs holds */
export const runsText = (runs: TextRun[]): string => runs.map((r) => r.text).join("");

/** the runs between `from` and `to`, offsets in their words (UTF-16), each keeping its marks */
export const sliceRuns = (runs: TextRun[], from: number, to: number): TextRun[] => {
  const out: TextRun[] = [];
  let at = 0;
  for (const run of runs) {
    const start = Math.max(from, at);
    const end = Math.min(to, at + run.text.length);
    if (start < end) out.push({ ...run, text: run.text.slice(start - at, end - at) });
    at += run.text.length;
  }
  return out;
};

/**
 * A text's lines run together on one line, each break drawn as a space at the
 * whole text's size `px` — how a line label or a one-line title shows a line
 * break. The line is as tall as its biggest letter.
 */
export const joinLines = (lines: TextRunLine[], px: number): TextRunLine => {
  const runs: TextRun[] = [];
  const push = (run: TextRun) => {
    const last = runs[runs.length - 1];
    if (last && sameMarks(last, run)) last.text += run.text;
    else runs.push({ ...run });
  };
  lines.forEach((line, i) => {
    if (i > 0) push({ text: " ", px, bold: false, italic: false, strike: false });
    for (const run of line.runs) push(run);
  });
  if (runs.length === 0) return { runs, px };
  return { runs, px: Math.max(...runs.map((r) => r.px)) };
};

/** whether every letter is unmarked at `px` — a style that only sets the whole text's size */
export const plainAt = (lines: TextRunLine[], px: number): boolean =>
  lines.every((line) => line.runs.every((r) => r.px === px && !r.bold && !r.italic && !r.strike));

/**
 * `ellipsize` for one styled line: cut where the next letter and an ellipsis
 * at the whole text's size `px` would no longer fit. The runs as they were when
 * all of them fit.
 */
export const ellipsizeRuns = (runs: TextRun[], maxWidth: number, px: number): TextRun[] => {
  if (runsWidth(runs) <= maxWidth) return runs;
  const ellipsis: TextRun = { text: "…", px, bold: false, italic: false, strike: false };
  const room = maxWidth - textWidth(ellipsis.text, px);
  const out: TextRun[] = [];
  let w = 0;
  cut: for (const run of runs) {
    for (const ch of graphemes(run.text)) {
      const step = clusterAdvance(ch) * run.px;
      if (w + step > room) break cut;
      w += step;
      const last = out[out.length - 1];
      if (last && sameMarks(last, run)) last.text += ch;
      else out.push({ ...run, text: ch });
    }
  }
  out.push(ellipsis);
  return out;
};
