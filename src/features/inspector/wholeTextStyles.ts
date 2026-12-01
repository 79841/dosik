import { useDiagramStore } from "../../shared/lib/store";
import {
  edgePartText,
  nodePartText,
  nodeStyledParts,
  type TextStyleChange,
  withTextStyles,
} from "../../shared/lib/store/textStyles";
import {
  defaultTextPx,
  EDGE_STYLED_PARTS,
  type EdgeStyledPart,
  type NodeStyledPart,
  setWholeMarks,
  sizePx,
  stepDown,
  stepOf,
  stepUp,
  type TextSize,
  type TextSizes,
  type TextStep,
  type TextStyle,
  textKind,
} from "../../shared/lib/textStyle";
import type {
  DiagramEdge,
  DiagramEdgeData,
  DiagramNode,
  ShapeNodeData,
} from "../../shared/lib/types";
import { nodeTextParts } from "../canvas/nodeTextParts";

/**
 * Whole-text styles (#282): the layer the edit bar's Text popover and the
 * right-click menus set — a size, bold, italic, strikethrough for all of a
 * text, never a few of its words (that is the text bar's, on an open text).
 * One model for both, so the two always agree on what a text has.
 */

/** one text the whole-text styles act on, with what it holds now */
export type WholeText = {
  id: string;
  text: string;
  style: TextStyle | undefined;
  /** its own size — its M */
  m: number;
} & ({ owner: "node"; part: NodeStyledPart } | { owner: "edge"; part: EdgeStyledPart });

/**
 * The texts of a shape these styles reach: the ones it shows that take
 * styles — a badge and a stereotype are fixed tags (#282 E1). `only` keeps
 * those parts alone.
 */
export const nodeTexts = (
  node: Pick<DiagramNode, "id" | "data">,
  only?: readonly NodeStyledPart[],
): WholeText[] => {
  const shown: readonly string[] = nodeTextParts(node.data);
  return nodeStyledParts(node.data.shape)
    .filter((part) => shown.includes(part) && (!only || only.includes(part)))
    .map((part) => ({
      owner: "node",
      id: node.id,
      part,
      text: nodePartText(node.data, part),
      style: node.data.textStyles?.[part],
      m: defaultTextPx(node.data.shape, part),
    }));
};

/** a line's labels it has (`only`: those parts alone) */
export const edgeTexts = (
  edge: Pick<DiagramEdge, "id" | "data">,
  only?: readonly EdgeStyledPart[],
): WholeText[] =>
  EDGE_STYLED_PARTS.filter(
    (part) => (!only || only.includes(part)) && edgePartText(edge.data, part) !== "",
  ).map((part) => ({
    owner: "edge",
    id: edge.id,
    part,
    text: edgePartText(edge.data, part),
    style: edge.data?.textStyles?.[part],
    m: defaultTextPx("edge", part),
  }));

// ── the Text popover's rows ─────────────────────────────────────────────────

/** a row of the Text popover: one kind of text of the selection */
export interface TextRow {
  label: string;
  /** how many texts the row sets — given when the selection is several things */
  count?: number;
  texts: WholeText[];
}

const ROW_ORDER = ["label", "description", "attributes", "methods", "columns", "line"] as const;
type RowKey = (typeof ROW_ORDER)[number];
const ONE: Record<RowKey, string> = {
  label: "Name",
  description: "Description",
  attributes: "Attributes",
  methods: "Methods",
  columns: "Fields",
  line: "Line labels",
};
const MANY: Record<RowKey, string> = { ...ONE, label: "Names", description: "Descriptions" };

/**
 * A row per text the selection shows (`EditBar-Shared` 2–8): a box's Name
 * and Description, a class's Name, Attributes and Methods, an entity's Name
 * and Fields, the rest their name. Several things picked: a row per kind
 * with its count — a line's labels one kind of their own.
 */
export const textRows = (
  shapes: readonly DiagramNode[],
  edges: readonly DiagramEdge[],
): TextRow[] => {
  const several = shapes.length + edges.length > 1;
  const groups = new Map<RowKey, WholeText[]>();
  const add = (key: RowKey, texts: WholeText[]) => {
    if (texts.length > 0) groups.set(key, [...(groups.get(key) ?? []), ...texts]);
  };
  for (const shape of shapes) {
    for (const text of nodeTexts(shape)) add(text.part as RowKey, [text]);
  }
  for (const edge of edges) add("line", edgeTexts(edge));
  return ROW_ORDER.flatMap((key) => {
    const texts = groups.get(key);
    if (!texts) return [];
    return [
      // a count of one reads singular — "Description · 1"
      {
        label: (several && texts.length > 1 ? MANY : ONE)[key],
        ...(several ? { count: texts.length } : {}),
        texts,
      },
    ];
  });
};

// ── what the texts have ─────────────────────────────────────────────────────

export type WholeMark = "bold" | "italic" | "strike";

export interface WholeState {
  /** the step every text is at — none when they differ or sit between steps */
  step: TextStep | undefined;
  /** the px every text is at — none when they differ */
  px: number | undefined;
  /** a style is on when every text has it whole */
  bold: boolean;
  italic: boolean;
  strike: boolean;
}

const shared = <T>(values: readonly T[]): T | undefined =>
  values.length > 0 && values.every((v) => v === values[0]) ? values[0] : undefined;

export const wholeState = (texts: readonly WholeText[]): WholeState => {
  const all = (mark: WholeMark) => texts.length > 0 && texts.every((t) => t.style?.[mark] === true);
  return {
    step: shared(texts.map((t) => stepOf(t.style?.size, t.m))),
    px: shared(texts.map((t) => sizePx(t.style?.size, t.m))),
    bold: all("bold"),
    italic: all("italic"),
    strike: all("strike"),
  };
};

// ── the edits ───────────────────────────────────────────────────────────────

/** what one press does: the styles it gives, and the sizes the diagram remembers */
export interface WholeEdit {
  changes: TextStyleChange[];
  remember?: TextSizes;
}

const change = (t: WholeText, style: TextStyle | undefined): TextStyleChange =>
  t.owner === "node"
    ? { owner: "node", id: t.id, part: t.part, style }
    : { owner: "edge", id: t.id, part: t.part, style };

const kindOf = (t: WholeText) => textKind(t.owner, t.part);

/** a size for all of each text — a new shape or line of the same kind takes it next (#282 E6) */
export const sizeEdit = (texts: readonly WholeText[], size: TextSize): WholeEdit => ({
  changes: texts.map((t) => change(t, setWholeMarks(t.text, t.style, { size }))),
  remember: Object.fromEntries(texts.map((t) => [kindOf(t), size])),
});

/** a style on for all of every text — or off, when every text already has it */
export const markEdit = (texts: readonly WholeText[], mark: WholeMark): WholeEdit => {
  const on = !wholeState(texts)[mark];
  return { changes: texts.map((t) => change(t, setWholeMarks(t.text, t.style, { [mark]: on }))) };
};

/**
 * A− A+: each text a step from its own size — a px between the steps goes to
 * the nearest one that way; one at S or XL stays. Each kind remembers the
 * first new size it took.
 */
export const stepEdit = (texts: readonly WholeText[], by: 1 | -1): WholeEdit => {
  const changes: TextStyleChange[] = [];
  const remember: TextSizes = {};
  for (const t of texts) {
    const size = (by > 0 ? stepUp : stepDown)(t.style?.size, t.m);
    if (sizePx(size, t.m) === sizePx(t.style?.size, t.m)) continue;
    changes.push(change(t, setWholeMarks(t.text, t.style, { size })));
    const kind = kindOf(t);
    if (!(kind in remember)) remember[kind] = size;
  }
  return { changes, remember };
};

/** one press, one undo step — none when nothing changes */
export const applyWholeEdit = ({ changes, remember }: WholeEdit): void =>
  useDiagramStore.getState().applyTextStyles(changes, remember);

/**
 * What a preview may change on the texts' shapes and lines — their styles, and
 * a card's size the store grows to hold them: what putting it back restores.
 */
export interface PreviewBase {
  nodes: Map<string, Pick<DiagramNode, "width" | "height"> & Pick<ShapeNodeData, "textStyles">>;
  edges: Map<string, Pick<DiagramEdgeData, "textStyles">>;
}

/** the texts' shapes and lines as they are, before a preview */
export const previewBase = (texts: readonly WholeText[]): PreviewBase => {
  const { nodes, edges } = useDiagramStore.getState();
  const ids = { node: new Set<string>(), edge: new Set<string>() };
  for (const t of texts) ids[t.owner].add(t.id);
  return {
    nodes: new Map(
      nodes
        .filter((n) => ids.node.has(n.id))
        .map((n) => [n.id, { width: n.width, height: n.height, textStyles: n.data.textStyles }]),
    ),
    edges: new Map(
      edges
        .filter((e) => ids.edge.has(e.id))
        .map((e) => [e.id, { textStyles: e.data?.textStyles }]),
    ),
  };
};

/**
 * Styles shown while a size is typed: the store's own edit — a card grows to
 * hold its texts as it would — with its undo step taken back, and nothing
 * remembered. The field puts the base back (`restorePreview`) and applies
 * what it keeps as one press when the typing ends, the way a drag commits once.
 */
export const previewWholeEdit = (changes: readonly TextStyleChange[]): void => {
  const { past, future } = useDiagramStore.getState();
  useDiagramStore.getState().applyTextStyles(changes);
  useDiagramStore.setState({ past, future });
};

/** the texts' shapes and lines back as they were before the preview — no undo step */
export const restorePreview = (base: PreviewBase): void =>
  useDiagramStore.setState((state) => ({
    nodes: state.nodes.map((n) => {
      const was = base.nodes.get(n.id);
      if (!was) return n;
      return {
        ...n,
        width: was.width,
        height: was.height,
        data: withTextStyles(n.data, was.textStyles),
      };
    }),
    edges: state.edges.map((e) => {
      const was = base.edges.get(e.id);
      return was && e.data ? { ...e, data: withTextStyles(e.data, was.textStyles) } : e;
    }),
  }));
