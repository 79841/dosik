/**
 * Label escaping for both Mermaid export paths — the single place that decides
 * what a label looks like on the way out.
 *
 * The two paths quote differently (flowchart wraps labels in `["…"]`, sequence
 * has no quoting device at all) so they escape different sets, but they must
 * agree on the characters they *both* mishandle. Before #52 they did not: a
 * multi-line label became `<br/>` in flowchart and a plain space in sequence,
 * so the same document exported two different diagrams.
 *
 * Characters that bite:
 *
 * - `;` is the statement separator — an unescaped one truncates the line and
 *   the rest fails to parse. (sequence only; the flowchart quotes cover it)
 * - `#` opens an entity reference. One that doesn't complete (`C# rocks`) ends
 *   the text right there, so the label survives parsing but arrives as `C`.
 * - `%%{…}%%` is read as an init directive anywhere in the document — it
 *   disappears from the label and reconfigures the whole diagram.
 * - `<` and `>` are **not** a parse problem — they survive as text and are then
 *   handed to the label renderer as HTML. `Vec<int>` renders as `Vec` followed
 *   by whatever the browser makes of an unknown `<int>` tag. Generics are
 *   common enough in real labels to matter, and class diagrams make them
 *   routine (#52).
 *
 * Escaping runs in one pass, before the line breaks go in: chained replaces
 * would re-escape the `;` that each entity ends with (turning `#` into
 * `#35#59;`), and escaping *after* inserting `<br/>` would mangle the break
 * markup itself.
 */
import { type TextStyle, textRuns } from "../../shared/lib/textStyle";

const ENTITY: Record<string, string> = {
  "#": "#35;",
  "%": "#37;",
  ";": "#59;",
  "<": "#60;",
  ">": "#62;",
};

/** Line-break markup Mermaid renders inside a label. Both paths use it (#52). */
const BR = "<br/>";

/** Sequence labels: no quoting device, so everything is escaped by hand. */
export const sequenceLabel = (label: string): string =>
  label
    .replace(/[#%;<>]/g, (c) => ENTITY[c] ?? c)
    .replace(/\r?\n/g, BR)
    .trim();

/**
 * Flowchart labels: the `["…"]` quotes already neutralise `;` and `%`, so only
 * the quote itself and the two HTML characters need escaping. A blank result
 * would emit `[""]`, which Mermaid rejects — hence the space fallback.
 */
export const flowchartLabel = (label: string): string =>
  label
    .replace(/"/g, "#quot;")
    .replace(/[<>]/g, (c) => ENTITY[c] ?? c)
    .replace(/\r?\n/g, BR)
    .trim() || " ";

/**
 * What a flowchart Markdown string (`"`…`"`) must not hold as itself (#282):
 * the label escapes, the backtick that would end the string (a raw one fails
 * the whole block), and Markdown's own marks and escape. Each is an entity,
 * which Mermaid decodes only after its Markdown reader has run.
 */
const MARKDOWN_ENTITY: Record<string, string> = {
  '"': "#quot;",
  "<": "#60;",
  ">": "#62;",
  "`": "#96;",
  "*": "#42;",
  _: "#95;",
  "\\": "#92;",
};

/** what Markdown counts as punctuation when it decides whether a mark may start or end there */
const PUNCTUATION = /[\p{P}\p{S}]/u;
const SPACE = /\s/u;

type Mark = "bold" | "italic";
const MARKS: readonly Mark[] = ["bold", "italic"];
const DELIMITER: Record<Mark, string> = { bold: "**", italic: "*" };

interface Letter {
  ch: string;
  bold: boolean;
  italic: boolean;
}
const PLAIN = { bold: false, italic: false };

const solid = (letter: Letter | undefined): letter is Letter =>
  letter !== undefined && !SPACE.test(letter.ch);

/**
 * Markdown opens and closes no mark on a space: a space keeps a mark only
 * where the letters on both sides of it have it.
 */
const settleSpaces = (letters: Letter[]) => {
  letters.forEach((letter, k) => {
    if (!SPACE.test(letter.ch)) return;
    let before = k - 1;
    while (before >= 0 && !solid(letters[before])) before--;
    let after = k + 1;
    while (after < letters.length && !solid(letters[after])) after++;
    for (const mark of MARKS) {
      letter[mark] = Boolean(letters[before]?.[mark] && letters[after]?.[mark]);
    }
  });
};

/** where the stretch of `mark` that holds letter `from` ends */
const stretchEnd = (letters: Letter[], from: number, mark: Mark): number => {
  let end = from;
  while (end < letters.length && letters[end]![mark]) end++;
  return end;
};

/** a letter as Markdown classes it beside a mark: an escaped one is an entity, a letter to it */
const kindOf = (ch: string | undefined): "space" | "punct" | "other" =>
  ch === undefined || SPACE.test(ch)
    ? "space"
    : PUNCTUATION.test(ch) && !MARKDOWN_ENTITY[ch]
      ? "punct"
      : "other";

/** one stretch of a mark as written: opened once, closed once */
interface Written {
  mark: Mark;
  /** the letters it covers */
  from: number;
  to: number;
  /** the marks opened inside it */
  held: Written[];
  /** `_` rather than `*` — see `markdownLine` */
  underscore: boolean;
}

type Piece = { text: string } | { opens: Written[]; closes: Written[] };
const isRun = (piece: Piece | undefined): piece is { opens: Written[]; closes: Written[] } =>
  piece !== undefined && "opens" in piece;

/**
 * The first mark held inside a `*` mark that marked (Mermaid's Markdown
 * reader) would misread, or null. marked finds a `*` mark's end by counting
 * the `*` runs after it: a run with a letter on each side is skipped (its
 * length and the mark's add up to a multiple of 3), one that opens adds, one
 * that closes takes away, and the mark ends where the count first reaches 0
 * — so an inner `**` against a letter on one side only (`a*b **c**d*e`) ends
 * it early or never. A mark opening or closing in the same run as the outer
 * one makes that run `***`, which skips nothing, and reads right.
 */
const misreadInside = (
  pieces: Piece[],
  kind: (i: number) => "space" | "punct" | "other",
): Written | null => {
  const at = new Map<Written, { open: number; close: number }>();
  pieces.forEach((piece, i) => {
    if (!isRun(piece)) return;
    for (const w of piece.opens) at.set(w, { open: i, close: i });
    for (const w of piece.closes) at.get(w)!.close = i;
  });
  for (const [outer, { open, close }] of at) {
    if (outer.underscore) continue;
    const inside = outer.held.filter((w) => at.get(w)!.open !== open && at.get(w)!.close !== close);
    if (inside.length === 0) continue;
    const runs = inside
      .flatMap((w) => [
        { w, i: at.get(w)!.open, opens: true },
        { w, i: at.get(w)!.close, opens: false },
      ])
      .sort((a, b) => a.i - b.i);
    const length = DELIMITER[outer.mark].length;
    let count = length;
    let skipped = 0;
    for (const { w, i, opens } of runs) {
      const runLength = DELIMITER[w.mark].length;
      const before = kind(i - 1);
      const after = kind(i + 1);
      if ((before === "other" && after === "other") || (before === "punct" && after === "punct")) {
        skipped += runLength;
        continue;
      }
      count += opens ? runLength : -runLength;
      if (count <= 0) return w;
    }
    count -= length;
    if (count > 0 || count + skipped < 0) return inside[0]!;
  }
  return null;
};

/**
 * One line as Markdown, and whether some of its marks had to go. Marks nest:
 * at each change the ones that end close, then the ones that start open, the
 * longer-lasting outside. A mark opened inside another and outlasting it
 * would have to close and open again against a letter (`**o*p****q*`), which
 * Markdown cannot read — it ends there with the other, and that is lost.
 * After a space it opens again (`**o*p*** *q*`).
 *
 * Markdown opens no mark between a letter and punctuation, and closes none
 * between punctuation and a letter — `call**(x)**` is not bold. There the
 * punctuation becomes a numeric entity, which Markdown reads as letters:
 * `call**#40;x)**` is. `*Ready?*` needs none.
 *
 * A mark that holds the other is written with `_` when it starts and ends
 * beside a space or punctuation: Mermaid's Markdown reader (marked) counts
 * the `*` runs inside a `*` mark and loses `*pay **service**s*` — the inner
 * `**` against a letter on one side only, as a Korean particle after a word
 * puts it — but reads `_pay **service**s_`.
 */
const markdownLine = (letters: Letter[]): { text: string; lost: boolean } => {
  settleSpaces(letters);
  let lost = false;
  const open: Written[] = [];
  const pieces: Piece[] = [];
  for (let k = 0; k <= letters.length; k++) {
    const letter = letters[k];
    const ending = open.findIndex((w) => !letter?.[w.mark]);
    const closes = ending >= 0 ? open.splice(ending).reverse() : [];
    if (solid(letter)) {
      for (const { mark } of closes) {
        if (!letter[mark]) continue;
        for (let j = k; j < letters.length && letters[j]![mark]; j++) letters[j]![mark] = false;
        lost = true;
      }
    }
    // nothing opens on a space: a mark that goes on past one opens again after it
    const opens = solid(letter)
      ? MARKS.filter((mark) => letter[mark] && !open.some((w) => w.mark === mark))
          .sort((a, b) => stretchEnd(letters, k, b) - stretchEnd(letters, k, a))
          .map((mark): Written => ({ mark, from: k, to: k, held: [], underscore: false }))
      : [];
    for (const w of closes) w.to = k;
    for (const w of opens) {
      for (const outer of open) outer.held.push(w);
      open.push(w);
    }
    if (opens.length > 0 || closes.length > 0) pieces.push({ opens, closes });
    if (letter) pieces.push({ text: letter.ch });
  }
  // a run of marks always sits between letters (or an end), never beside another
  const numeric = new Set<number>();
  const kind = (i: number) => {
    const piece = pieces[i];
    return numeric.has(i) ? "other" : kindOf(piece && !isRun(piece) ? piece.text : undefined);
  };
  pieces.forEach((piece, i) => {
    if (!isRun(piece)) return;
    if (piece.opens.length && kind(i + 1) === "punct" && kind(i - 1) === "other")
      numeric.add(i + 1);
    if (piece.closes.length && kind(i - 1) === "punct" && kind(i + 1) === "other")
      numeric.add(i - 1);
  });
  pieces.forEach((piece, i) => {
    if (!isRun(piece)) return;
    for (const w of piece.opens) w.underscore = w.held.length > 0 && kind(i - 1) !== "other";
    // closing, it keeps `_` only if a letter does not follow
    for (const w of piece.closes) if (kind(i + 1) === "other") w.underscore = false;
  });
  const misread = misreadInside(pieces, kind);
  if (misread) {
    for (let j = misread.from; j < misread.to; j++) letters[j]![misread.mark] = false;
    return { text: markdownLine(letters).text, lost: true };
  }
  const delimiter = (w: Written) =>
    w.underscore ? DELIMITER[w.mark].replace(/\*/g, "_") : DELIMITER[w.mark];
  const text = pieces
    .map((piece, i) =>
      isRun(piece)
        ? [...piece.closes, ...piece.opens].map(delimiter).join("")
        : numeric.has(i)
          ? `#${piece.text.codePointAt(0)};`
          : (MARKDOWN_ENTITY[piece.text] ?? piece.text),
    )
    .join("");
  return { text, lost };
};

/**
 * A flowchart label as a Mermaid Markdown string's inside (#282): the name's
 * bold and italic as `**` and `*`, then `tail` (a badge, a description) as
 * plain text. `lost` says a mark could not be written (see `markdownLine`).
 * Null when no letter is bold or italic — the label keeps the plain string
 * `flowchartLabel` writes, so an unstyled diagram exports as it always did.
 * Strikethrough and sizes have no Markdown form here.
 */
export const flowchartMarkdown = (
  label: string,
  style: TextStyle | undefined,
  tail: string,
): { markdown: string; lost: boolean } | null => {
  // each UTF-16 unit's marks, the line breaks plain (sizes play no part here)
  const flags = textRuns(label, style, 0).flatMap((line, i) => [
    ...(i > 0 ? [PLAIN] : []),
    ...line.runs.flatMap((run) =>
      Array.from({ length: run.text.length }, () => ({ bold: run.bold, italic: run.italic })),
    ),
  ]);
  const lines: Letter[][] = [[]];
  let at = 0;
  for (const ch of label + tail) {
    const flag = flags[at] ?? PLAIN;
    at += ch.length;
    if (ch === "\r") continue;
    if (ch === "\n") lines.push([]);
    else lines[lines.length - 1]!.push({ ch, ...flag });
  }
  if (!lines.some((line) => line.some((l) => solid(l) && (l.bold || l.italic)))) return null;
  const written = lines.map(markdownLine);
  return {
    markdown: written
      .map((line) => line.text)
      .join(BR)
      .trim(),
    lost: written.some((line) => line.lost),
  };
};

/**
 * erDiagram labels (#5): quoted like flowchart, but the quotes do not
 * neutralise `%` or `\` there — a single one fails the whole block — and a
 * quote cannot be written raw (#156, checked against mermaid's parser).
 * Everything that bites becomes a numeric entity; a blank result, rejected
 * like flowchart's, becomes a space.
 */
const ER_ENTITY: Record<string, string> = {
  ...ENTITY,
  '"': "#34;",
  "\\": "#92;",
};

export const erLabel = (label: string): string =>
  label
    .replace(/["\\#%;<>]/g, (c) => ER_ENTITY[c] ?? c)
    .replace(/\r?\n/g, BR)
    .trim() || " ";

/**
 * One word of an erDiagram attribute (its type or its name). The attribute
 * grammar is stricter than a label's (#156, checked against mermaid's parser):
 * - letters of any script, decimal digits and `_ ( ) [ ] . -` only — `½` and
 *   other non-decimal numerals fail even after an underscore;
 * - the first character must be a letter or `_`: `2fa_enabled`, `(decimal)`
 *   and `-x` each fail the whole block;
 * - `PK`/`FK`/`UK` are key tokens and fail in either place.
 * Spaces become underscores; a word with nothing left is `fallback`.
 */
export const erAttributeWord = (value: string, fallback: string): string => {
  const kept = value.replace(/\s+/g, "_").replace(/[^\p{L}\p{Nd}_()[\].-]/gu, "");
  if (kept === "") return fallback;
  const led = /^[\p{L}_]/u.test(kept) ? kept : `_${kept}`;
  return /^(pk|fk|uk)$/i.test(led) ? `${led}_` : led;
};
