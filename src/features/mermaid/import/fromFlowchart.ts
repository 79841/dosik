import { type IconId, isIconId } from "../../../shared/lib/iconIds";
import {
  defaultTextPx,
  normalizeTextSize,
  normalizeTextStyle,
  type TextStyle,
} from "../../../shared/lib/textStyle";
import type { AgentOp, MarkerShape, PaletteColor, ShapeKind } from "../../../shared/lib/types";
import { decodeMarkdownLabel, type StyledLabel } from "./markdownLabel";
import { decodeLabel, fontSizeFromStyles, paletteFromStyles } from "./mermaidText";
import { type Cluster, type ImportPlan, layoutDirection } from "./plan";

/** the parts of Mermaid's flowchart db this reads (mermaid 11) */
/** "markdown" for a `"`…`"` string, whose text is the Markdown as written (#282) */
type LabelType = "text" | "string" | "markdown";
interface FlowVertex {
  id: string;
  text?: string;
  labelType?: LabelType;
  type?: string;
  styles?: string[];
  classes?: string[];
}
interface FlowEdge {
  start: string;
  end: string;
  type?: string;
  stroke?: string;
  text?: string;
  labelType?: LabelType;
  style?: string[];
}
interface FlowSubGraph {
  id: string;
  title?: string;
  labelType?: LabelType;
  nodes: string[];
}
export interface FlowDb {
  getVertices(): Map<string, FlowVertex>;
  getEdges(): FlowEdge[];
  getSubGraphs(): FlowSubGraph[];
  getDirection(): string | undefined;
  getClasses(): Map<string, { styles?: string[] }>;
}

/**
 * Mermaid node shapes, classic brackets and the `@{ shape: … }` names alike,
 * as the canvas shapes nearest them. Anything else — flags, subroutines,
 * the many new shapes — is a box.
 */
const SHAPES: Record<string, ShapeKind> = {
  round: "rounded",
  rounded: "rounded",
  stadium: "ellipse",
  pill: "ellipse",
  circle: "ellipse",
  circ: "ellipse",
  "sm-circ": "ellipse",
  doublecircle: "ellipse",
  "dbl-circ": "ellipse",
  ellipse: "ellipse",
  diamond: "diamond",
  diam: "diamond",
  question: "diamond",
  decision: "diamond",
  hexagon: "hexagon",
  hex: "hexagon",
  cylinder: "cylinder",
  cyl: "cylinder",
  db: "cylinder",
  database: "cylinder",
  lean_right: "parallelogram",
  lean_left: "parallelogram",
  "lean-r": "parallelogram",
  "lean-l": "parallelogram",
  trapezoid: "parallelogram",
  inv_trapezoid: "parallelogram",
  "trap-b": "parallelogram",
  "trap-t": "parallelogram",
  text: "text",
};

/** an end of a link: `>` an arrowhead, `o` a circle, `x` a cross the canvas has no mark for */
const END: Record<string, MarkerShape> = { point: "arrow", circle: "circle", cross: "none" };

/** a `==>` link — heavier than the default the way Mermaid's thick link is */
const THICK_WIDTH = 2.8;

/**
 * The app's own export notes an icon node above its declaration:
 * `%% icon: database (n_db)` (#160). Read back, the box is that icon again.
 */
const iconNotes = (code: string): Map<string, IconId> => {
  const icons = new Map<string, IconId>();
  for (const m of code.matchAll(/^\s*%% icon: (\S+) \(([^)]+)\)\s*$/gm)) {
    if (isIconId(m[1])) icons.set(m[2]!, m[1]);
  }
  return icons;
};

/** a label as text, and the bold and italic of a Markdown string (#282) */
const labelOf = (text: string | undefined, type: LabelType | undefined): StyledLabel =>
  type === "markdown" ? decodeMarkdownLabel(text) : { text: decodeLabel(text) };

/**
 * A name's text styles (#282): its Markdown marks, and a `font-size` in px as
 * its whole size — the shape's own size is no size. Undefined when nothing is
 * left.
 */
const nameStyles = (
  name: StyledLabel,
  shape: ShapeKind,
  styles: readonly string[],
): { textStyles: { label: TextStyle } } | undefined => {
  const size = normalizeTextSize(fontSizeFromStyles(styles));
  const label = normalizeTextStyle(name.text, {
    ...name.style,
    ...(size !== undefined && size !== defaultTextPx(shape, "label") ? { size } : {}),
  });
  return label ? { textStyles: { label } } : undefined;
};

export const fromFlowchart = (db: FlowDb, code: string): Omit<ImportPlan, "kind"> => {
  const omitted: string[] = [];
  const ops: AgentOp[] = [];
  const classDefs = db.getClasses();
  const icons = iconNotes(code);
  const ids = new Map<string, string>();
  const vertices = [...db.getVertices().values()];
  const subgraphs = db.getSubGraphs();
  const subgraphIds = new Set(subgraphs.map((s) => s.id));

  vertices.forEach((v, i) => {
    // a subgraph that an edge names shows up as a vertex too — it is drawn as its frame
    if (subgraphIds.has(v.id)) return;
    const id = `n${i}`;
    ids.set(v.id, id);
    const classes = v.classes ?? [];
    if (classes.includes("clickable")) omitted.push("click links");
    // `classDef default` styles every node without being listed in its classes
    const styles = [
      ...(classDefs.get("default")?.styles ?? []),
      ...classes.flatMap((name) => classDefs.get(name)?.styles ?? []),
      ...(v.styles ?? []),
    ];
    const color: PaletteColor | null = paletteFromStyles(styles);
    const icon = icons.get(v.id);
    const shape = icon ? "icon" : (SHAPES[v.type ?? ""] ?? "rect");
    const name = labelOf(v.text, v.labelType);
    ops.push({
      op: "add_node",
      node: {
        id,
        label: name.text || v.id,
        shape,
        ...(icon ? { icon } : {}),
        ...(color ? { color } : {}),
        ...nameStyles(name, shape, styles),
        // in declaration order along the flow — the layout reads it for shapes with no links
        x: i * 10,
        y: i * 10,
      },
    });
  });

  const clusters: Cluster[] = [];
  const vertexOf = db.getVertices();
  subgraphs.forEach((s, i) => {
    const id = `f${i}`;
    ids.set(s.id, id);
    const title = labelOf(s.title, s.labelType);
    // a `style` line naming the subgraph leaves a vertex of that id behind
    const styles = vertexOf.get(s.id)?.styles ?? [];
    // the export writes a frame's colour on that line too
    const color: PaletteColor | null = paletteFromStyles(styles);
    ops.push({
      op: "add_node",
      node: {
        id,
        label: title.text || s.id,
        shape: "frame",
        ...(color ? { color } : {}),
        ...nameStyles(title, "frame", styles),
        x: 0,
        y: 0,
      },
    });
  });
  for (const s of subgraphs) {
    clusters.push({
      id: ids.get(s.id)!,
      members: s.nodes.map((n) => ids.get(n)).filter((n): n is string => Boolean(n)),
    });
  }

  db.getEdges().forEach((e, i) => {
    // a frame cannot end a line on the canvas — a link to a subgraph itself is left out
    if (subgraphIds.has(e.start) || subgraphIds.has(e.end)) {
      omitted.push("links to subgraphs");
      return;
    }
    const source = ids.get(e.start);
    const target = ids.get(e.end);
    if (!source || !target) return;
    // `~~~` only spaces the layout; there is no line to draw
    if (e.stroke === "invisible") return;
    if (e.style?.length) omitted.push("link styles");
    const type = e.type ?? "arrow_point";
    const both = type.startsWith("double_arrow_");
    const end = END[type.replace(/^(double_)?arrow_/, "")] ?? "none";
    if (type.endsWith("_cross")) omitted.push("x line ends");
    const label = labelOf(e.text, e.labelType);
    ops.push({
      op: "add_edge",
      edge: {
        id: `e${i}`,
        source,
        target,
        ...(label.text ? { label: label.text } : {}),
        ...(label.text && label.style ? { textStyles: { label: label.style } } : {}),
        variant: e.stroke === "dotted" ? "dashed" : "solid",
        markerStart: both ? end : "none",
        markerEnd: end,
        ...(e.stroke === "thick" ? { width: THICK_WIDTH } : {}),
      },
    });
  });

  return {
    ops,
    omitted,
    layout: { direction: layoutDirection(db.getDirection()), clusters },
  };
};
