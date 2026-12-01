import { takesDecor } from "../nodeDecor";
import {
  EDGE_STYLED_PARTS,
  type EdgeStyledPart,
  type EdgeTextStyles,
  type NodeStyledPart,
  type NodeTextStyles,
  normalizeTextSize,
  normalizeTextStyle,
  TEXT_KINDS,
  type TextKind,
  type TextSize,
  type TextSizes,
  type TextStyle,
  textKind,
} from "../textStyle";
import type { DiagramEdgeData, ShapeKind, ShapeNodeData } from "../types";

/**
 * The store's side of styled text (#282): which texts a shape draws, how a
 * style rides along when its text changes, and the sizes a diagram
 * remembers for the next shape and line. The style model itself is
 * `textStyle.ts`.
 */

/** the texts a shape draws that take styles — an image's label is its alt text, an anchor draws none */
export const nodeStyledParts = (shape: ShapeKind): NodeStyledPart[] => {
  if (shape === "anchor" || shape === "image") return [];
  if (shape === "class") return ["label", "attributes", "methods"];
  if (shape === "entity") return ["label", "columns"];
  return takesDecor(shape) ? ["label", "description"] : ["label"];
};

/** a part's text as its spans count it — a field kept as rows is its rows joined with "\n" */
export const nodePartText = (data: Partial<ShapeNodeData>, part: NodeStyledPart): string => {
  const value = data[part];
  if (Array.isArray(value)) return value.join("\n");
  return typeof value === "string" ? value : "";
};

export const edgePartText = (
  data: Partial<DiagramEdgeData> | undefined,
  part: EdgeStyledPart,
): string => {
  const value = data?.[part];
  return typeof value === "string" ? value : "";
};

const partStyle = (raw: unknown, part: string): unknown =>
  typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>)[part] : undefined;

// the keys asked about are part and kind names, none of them on Object.prototype
const hasPart = (raw: unknown, part: string): boolean =>
  typeof raw === "object" && raw !== null && part in raw;

/**
 * A text's styles after an edit. A part the edit gives a style takes it,
 * made sound for its new text (undefined clears it); a part whose text
 * changed without one loses its style — a text sent alone replaced it whole;
 * every other part keeps its own. Parts the owner no longer draws go.
 * `given` absent means the edit carried no styles at all.
 */
const fitStyles = <P extends string>(
  parts: readonly P[],
  textBefore: (part: P) => string,
  textAfter: (part: P) => string,
  before: unknown,
  given: { textStyles?: unknown },
): Partial<Record<P, TextStyle>> | undefined => {
  // an edit that sets the whole field to nothing clears every part
  if ("textStyles" in given && given.textStyles === undefined) return undefined;
  const out: Partial<Record<P, TextStyle>> = {};
  for (const part of parts) {
    const text = textAfter(part);
    const style = hasPart(given.textStyles, part)
      ? partStyle(given.textStyles, part)
      : text === textBefore(part)
        ? partStyle(before, part)
        : undefined;
    const sound = normalizeTextStyle(text, style);
    if (sound) out[part] = sound;
  }
  return Object.keys(out).length > 0 ? out : undefined;
};

/** a shape's styles made sound for its texts — undefined when none is left (file open, paste, duplicate) */
export const normalizeNodeTextStyles = (
  data: ShapeNodeData,
  raw: unknown = data.textStyles,
): NodeTextStyles | undefined =>
  fitStyles(
    nodeStyledParts(data.shape),
    (part) => nodePartText(data, part),
    (part) => nodePartText(data, part),
    raw,
    {},
  );

/** a line's label styles made sound — undefined when none is left */
export const normalizeEdgeTextStyles = (
  data: Partial<DiagramEdgeData>,
  raw: unknown = data.textStyles,
): EdgeTextStyles | undefined =>
  fitStyles(
    EDGE_STYLED_PARTS,
    (part) => edgePartText(data, part),
    (part) => edgePartText(data, part),
    raw,
    {},
  );

/** a shape's styles after an edit that took `before` to `after` — see `fitStyles` */
export const fitNodeTextStyles = (
  before: ShapeNodeData,
  after: ShapeNodeData,
  patch: { textStyles?: unknown },
): NodeTextStyles | undefined =>
  fitStyles(
    nodeStyledParts(after.shape),
    (part) => nodePartText(before, part),
    (part) => nodePartText(after, part),
    before.textStyles,
    patch,
  );

/** a line's label styles after an edit — see `fitStyles` */
export const fitEdgeTextStyles = (
  before: Partial<DiagramEdgeData> | undefined,
  after: Partial<DiagramEdgeData>,
  patch: { textStyles?: unknown },
): EdgeTextStyles | undefined =>
  fitStyles(
    EDGE_STYLED_PARTS,
    (part) => edgePartText(before, part),
    (part) => edgePartText(after, part),
    before?.textStyles,
    patch,
  );

/** `data` with its `textStyles` set to `styles`, the field gone when there are none */
export const withTextStyles = <T extends { textStyles?: unknown }>(
  data: T,
  styles: T["textStyles"] | undefined,
): T => {
  const { textStyles: _old, ...rest } = data;
  return (styles ? { ...rest, textStyles: styles } : rest) as T;
};

/** a reversed line's styles: what is written at each end stays with it, so its style does too */
export const reversedEdgeTextStyles = (styles: EdgeTextStyles): EdgeTextStyles => {
  const { labelStart, labelEnd, ...rest } = styles;
  return {
    ...rest,
    ...(labelEnd ? { labelStart: labelEnd } : {}),
    ...(labelStart ? { labelEnd: labelStart } : {}),
  };
};

/** whether two plain JSON values say the same — styles are compared, not their objects */
export const sameJson = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a).filter((k) => (a as Record<string, unknown>)[k] !== undefined);
  const kb = Object.keys(b).filter((k) => (b as Record<string, unknown>)[k] !== undefined);
  return (
    ka.length === kb.length &&
    ka.every((k) => sameJson((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
  );
};

// ── the remembered sizes (#282 E6) ────────────────────────────────────────────

/** a document's remembered sizes as a file gave them, made sound — M is a text's own size, not kept */
export const normalizeTextSizes = (raw: unknown): TextSizes => {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {};
  const out: TextSizes = {};
  for (const kind of TEXT_KINDS) {
    const size = normalizeTextSize((raw as Record<string, unknown>)[kind]);
    if (size !== undefined && size !== "M") out[kind] = size;
  }
  return out;
};

/**
 * `current` with `remember` laid over it: a kind given a size takes it, one
 * given M or nothing is forgotten. The same object when nothing changed.
 */
export const mergeTextSizes = (current: TextSizes, remember: TextSizes): TextSizes => {
  const next: TextSizes = { ...current };
  for (const kind of TEXT_KINDS) {
    if (!(kind in remember)) continue;
    const size = normalizeTextSize(remember[kind]);
    if (size === undefined || size === "M") delete next[kind];
    else next[kind] = size;
  }
  return sameJson(current, next) ? current : next;
};

/** the size the diagram last gave this kind of text — undefined: the text's own (M) */
export const rememberedTextSize = (
  state: { textSizes: TextSizes },
  kind: TextKind,
): TextSize | undefined => state.textSizes[kind];

/**
 * What a shape the user just made takes from the remembered sizes: its name,
 * and a class's or an entity's rows. Never a paste's, an agent's or a file's.
 */
export const rememberedNodeTextStyles = (
  shape: ShapeKind,
  sizes: TextSizes,
): NodeTextStyles | undefined => {
  const out: NodeTextStyles = {};
  for (const part of nodeStyledParts(shape)) {
    // a description is the user's to add; it is not there yet
    if (part === "description") continue;
    const size = sizes[textKind("node", part)];
    if (size !== undefined && size !== "M") out[part] = { size };
  }
  return Object.keys(out).length > 0 ? out : undefined;
};

/** what a line the user just drew takes: every label at the remembered line label size */
export const rememberedEdgeTextStyles = (sizes: TextSizes): EdgeTextStyles | undefined => {
  const size = sizes.lineLabel;
  if (size === undefined || size === "M") return undefined;
  return Object.fromEntries(EDGE_STYLED_PARTS.map((part) => [part, { size }]));
};

/** one text's style, set by `applyTextStyles` — undefined clears it */
export type TextStyleChange =
  | { owner: "node"; id: string; part: NodeStyledPart; style: TextStyle | undefined }
  | { owner: "edge"; id: string; part: EdgeStyledPart; style: TextStyle | undefined };
