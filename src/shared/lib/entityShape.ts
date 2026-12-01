import { effectiveMarkerEnd } from "./edgeUtils";
import { sliceRuns } from "./textLayout";
import type { NodeTextStyles, TextRun, TextRunLine } from "./textStyle";
import type { MarkerShape, ShapeNodeData } from "./types";
import {
  cardName,
  cardRunsWidth,
  MAX_CLASS_MEMBERS,
  rowRuns,
  sanitizeClassMembers,
  textWidth,
} from "./classShape";

/**
 * Columns are kept like a class box's members: one per line, line breaks
 * flattened, blank lines dropped, at most MAX_CLASS_MEMBERS (40) rows — the
 * same rule, under the name an entity's code reads by (#156).
 */
export const sanitizeEntityColumns = sanitizeClassMembers;
export const MAX_ENTITY_COLUMNS = MAX_CLASS_MEMBERS;

/**
 * The ERD entity (#5): a table — the entity's name in a header band, then one
 * row per column. Columns are raw lines like `id uuid PK`, for the same reason
 * class members are (see `classShape.ts`): one-line entry is how every ERD
 * tool is fed, and a line needs no migration if rows become fields later.
 */
export const ENTITY_HEADER_H = 32;
export const ENTITY_ROW_H = 20;
/** padding above and below the column rows */
export const ENTITY_ROWS_PAD = 6;
/** narrowest left gutter a key badge sits in — kept even without keys so names line up */
export const ENTITY_KEY_W = 30;
export const ENTITY_KEY_FONT = 9;
/** space between a key badge and the column name */
const KEY_GAP = 6;
export const ENTITY_TEXT_PAD = 10;
export const ENTITY_NAME_FONT = 12;
export const ENTITY_COLUMN_FONT = 11.5;
/** gap between a column's name and its type */
const NAME_TYPE_GAP = 16;

export type ColumnKey = "PK" | "FK" | "UK";
const KEYS: ColumnKey[] = ["PK", "FK", "UK"];

export interface Column {
  name: string;
  type: string;
  keys: ColumnKey[];
}

/**
 * `name type… [KEYS]`: the first word is the name, a trailing word made only
 * of PK/FK/UK (comma-joined, any case) is the keys, the rest is the type. Only
 * the *last* word counts as keys, so `pk_seq bigint` keeps its name.
 */
export const parseColumn = (line: string): Column => {
  const words = line.trim().split(/\s+/).filter(Boolean);
  const name = words.shift() ?? "";
  let keys: ColumnKey[] = [];
  const last = words[words.length - 1];
  if (last) {
    const parts = last.toUpperCase().split(",");
    if (parts.every((p) => (KEYS as string[]).includes(p))) {
      keys = parts as ColumnKey[];
      words.pop();
    }
  }
  return { name, type: words.join(" "), keys };
};

/**
 * Where a column line's name, type and keys sit in it, as offsets — the words
 * `parseColumn` reads, so a style laid over the line (#282) finds its letters.
 */
export const columnSpans = (
  line: string,
): { name: [number, number]; type: [number, number] | null } => {
  const words = [...line.matchAll(/\S+/g)].map((m): [number, number] => [
    m.index,
    m.index + m[0].length,
  ]);
  const name = words.shift() ?? [0, 0];
  const keyed = parseColumn(line).keys.length > 0;
  if (keyed) words.pop();
  const first = words[0];
  const last = words[words.length - 1];
  return { name, type: first && last ? [first[0], last[1]] : null };
};

/**
 * Width of the key gutter: the widest badge in this table (`PK,FK` needs more
 * than `PK`), never under ENTITY_KEY_W. One value per table so every name
 * starts in the same column.
 */
export const entityKeyGutter = (columns: string[] | undefined): number => {
  const widest = (columns ?? []).reduce((max, line) => {
    const { keys } = parseColumn(line);
    return keys.length > 0 ? Math.max(max, textWidth(keys.join(","), ENTITY_KEY_FONT)) : max;
  }, 0);
  return Math.max(ENTITY_KEY_W, Math.ceil(ENTITY_TEXT_PAD + widest + KEY_GAP));
};

/** what an entity card's layout reads — the store's data, or the drawing's props */
type EntityData = Pick<ShapeNodeData, "columns"> & {
  label?: string;
  textStyles?: NodeTextStyles;
};

/** one column row: its parts, the name's and the type's words as runs (#282) */
export interface EntityRow {
  column: Column;
  name: TextRun[];
  type: TextRun[];
  /** the biggest letter of its name and type — the key is a fixed tag */
  px: number;
  top: number;
  height: number;
}

export interface EntityLayout {
  headerH: number;
  name: TextRunLine;
  rows: EntityRow[];
  /** what the card needs for its content */
  height: number;
}

/**
 * An entity card's parts, top to bottom: the header band, then a row per
 * column. A styled row (#282) is as tall as its biggest letter at the card's
 * own row-to-text ratio, the header likewise — unstyled, every part is the
 * size it always was.
 */
export const entityLayout = (data: EntityData): EntityLayout => {
  const styles = data.textStyles;
  const name = cardName(data.label ?? "", styles?.label, ENTITY_NAME_FONT);
  const headerH = ENTITY_HEADER_H * (name.px / ENTITY_NAME_FONT);
  const columns = data.columns ?? [];
  const lines = rowRuns(columns, styles?.columns, ENTITY_COLUMN_FONT);
  let y = headerH + ENTITY_ROWS_PAD;
  const rows = columns.map((line, i): EntityRow => {
    const runs = lines[i]?.runs ?? [];
    const spans = columnSpans(line);
    const nameRuns = sliceRuns(runs, ...spans.name);
    const typeRuns = spans.type ? sliceRuns(runs, ...spans.type) : [];
    const px = Math.max(...[...nameRuns, ...typeRuns].map((r) => r.px), 0) || ENTITY_COLUMN_FONT;
    const height = ENTITY_ROW_H * (px / ENTITY_COLUMN_FONT);
    const row = { column: parseColumn(line), name: nameRuns, type: typeRuns, px, top: y, height };
    y += height;
    return row;
  });
  return { headerH, name, rows, height: rows.length > 0 ? y + ENTITY_ROWS_PAD : headerH };
};

export const entityNodeHeight = (data: EntityData): number => entityLayout(data).height;

/** width that fits the name and every row; a user resize may only add to it */
export const entityNodeWidth = (data: EntityData, minimum: number): number => {
  const gutter = entityKeyGutter(data.columns);
  const styles = data.textStyles;
  const rows = styles?.columns
    ? entityLayout(data).rows.map(
        (row) =>
          gutter +
          cardRunsWidth(row.name) +
          (row.type.length > 0 ? NAME_TYPE_GAP + cardRunsWidth(row.type) : 0) +
          ENTITY_TEXT_PAD,
      )
    : (data.columns ?? []).map((line) => {
        const { name, type } = parseColumn(line);
        return (
          gutter +
          textWidth(name, ENTITY_COLUMN_FONT) +
          (type ? NAME_TYPE_GAP + textWidth(type, ENTITY_COLUMN_FONT) : 0) +
          ENTITY_TEXT_PAD
        );
      });
  const name = styles?.label
    ? cardRunsWidth(cardName(data.label ?? "", styles.label, ENTITY_NAME_FONT).runs)
    : textWidth(data.label ?? "", ENTITY_NAME_FONT);
  return Math.ceil(Math.max(minimum, name + ENTITY_TEXT_PAD * 2, ...rows));
};

/**
 * Relationships between entities, as the two crow's-foot ends they are.
 * Drawn parent → child: the start is the "one" side.
 */
export const ERD_RELATIONS = [
  { id: "one-to-one", label: "One to one", hint: "1 — 1" },
  { id: "one-to-many", label: "One to many", hint: "1 — 1..N" },
  { id: "one-to-zero-many", label: "One to zero or many", hint: "1 — 0..N" },
  { id: "many-to-many", label: "Many to many", hint: "0..N — 0..N" },
] as const satisfies readonly { id: string; label: string; hint: string }[];

export type ErdRelationId = (typeof ERD_RELATIONS)[number]["id"];

export const ERD_RELATION_STYLE: Record<
  ErdRelationId,
  { markerStart: MarkerShape; markerEnd: MarkerShape }
> = {
  "one-to-one": { markerStart: "one", markerEnd: "one" },
  "one-to-many": { markerStart: "one", markerEnd: "one-many" },
  "one-to-zero-many": { markerStart: "one", markerEnd: "zero-many" },
  "many-to-many": { markerStart: "zero-many", markerEnd: "zero-many" },
};

export const matchErdRelation = (data: {
  markerStart?: MarkerShape;
  markerEnd?: MarkerShape;
}): ErdRelationId | null => {
  for (const { id } of ERD_RELATIONS) {
    const style = ERD_RELATION_STYLE[id];
    if (
      (data.markerStart ?? "none") === style.markerStart &&
      effectiveMarkerEnd(data) === style.markerEnd
    ) {
      return id;
    }
  }
  return null;
};

/**
 * Mermaid `erDiagram` cardinality for one end. The left end is written before
 * `--` and the right after it, mirrored: `||--o{`. Any end that is not a
 * crow's foot reads as "exactly one" — erDiagram needs a cardinality on both.
 */
export const mermaidCardinality = (marker: MarkerShape, side: "left" | "right"): string => {
  const table: Record<string, [string, string]> = {
    one: ["||", "||"],
    "zero-one": ["|o", "o|"],
    "one-many": ["}|", "|{"],
    "zero-many": ["}o", "o{"],
  };
  const pair = table[marker] ?? table.one!;
  return side === "left" ? pair[0] : pair[1];
};
