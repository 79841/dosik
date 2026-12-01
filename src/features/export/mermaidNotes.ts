import { COLOR_TOKENS } from "../../shared/lib/palette";
import {
  defaultTextPx,
  type EdgeStyledPart,
  type NodeStyledPart,
  normalizeTextSize,
  sizePx,
  type TextRunLine,
  textRuns,
} from "../../shared/lib/textStyle";
import type { DiagramEdge, DiagramNode, ShapeNodeData } from "../../shared/lib/types";
import { flowchartMarkdown } from "./mermaidEscape";

/**
 * What a Mermaid export could not carry, said in the export itself (#194):
 * one `%% omitted` comment right under the diagram keyword, the form the
 * sequence export started (#25). Mermaid does not draw comments; the preview
 * reads them back to show the same list (`omittedFrom`). Null when nothing
 * was left out.
 */
export const omittedNote = (diagram: string, omitted: string[]): string | null =>
  omitted.length > 0
    ? `    %% omitted (no ${diagram} equivalent): ${[...new Set(omitted)].join(", ")}`
    : null;

/** puts the note under the diagram keyword (line 0), where every export keeps it */
export const withOmittedNote = (lines: string[], diagram: string, omitted: string[]): string[] => {
  const note = omittedNote(diagram, omitted);
  return note ? [lines[0]!, note, ...lines.slice(1)] : lines;
};

/** the omitted things an export lists, read back from its Mermaid source */
export const omittedFrom = (code: string): string[] =>
  code
    .split("\n")
    .map((line) => line.match(/^\s*%% omitted \(no [^)]*\): (.+)$/)?.[1])
    .filter((list): list is string => Boolean(list))
    .flatMap((list) => list.split(", "));

/**
 * A shape's colour as a Mermaid `style` line — the light palette, the one an
 * exported file is read in. The default grey (`mono`) is close to Mermaid's
 * own look already and gets no colour. `fontPx`, where the diagram takes it,
 * adds the name's size to the same line (#274 D13); a shape with neither gets
 * no line.
 */
export const styleLines = (
  nodes: DiagramNode[],
  ids: Map<string, string>,
  fontPx?: (node: DiagramNode) => number | undefined,
): string[] =>
  nodes.flatMap((node) => {
    const id = ids.get(node.id);
    if (!id) return [];
    const parts: string[] = [];
    const token = node.data.color === "mono" ? undefined : COLOR_TOKENS[node.data.color];
    if (token) parts.push(`fill:${token.fill}`, `stroke:${token.stroke}`, `color:${token.text}`);
    const px = fontPx?.(node);
    if (px !== undefined) parts.push(`font-size:${px}px`);
    return parts.length > 0 ? [`    style ${id} ${parts.join(",")}`] : [];
  });

/** a shape's name size in px, when it is not the shape's own — a flowchart's `font-size` (#282) */
export const namePx = (node: DiagramNode): number | undefined => {
  const m = defaultTextPx(node.data.shape, "label");
  const px = sizePx(normalizeTextSize(node.data.textStyles?.label?.size), m);
  return px === m ? undefined : px;
};

const NODE_TEXT: Record<NodeStyledPart, (data: ShapeNodeData) => string | undefined> = {
  label: (d) => d.label,
  description: (d) => d.description,
  attributes: (d) => d.attributes?.join("\n"),
  methods: (d) => d.methods?.join("\n"),
  columns: (d) => d.columns?.join("\n"),
};

/** whether any letter is drawn other than plain at `px` */
const offPlain = (lines: TextRunLine[], px: number): boolean =>
  lines.some((line) => line.runs.some((r) => r.bold || r.italic || r.strike || r.px !== px));

/**
 * Whether a shape's text is styled (#282) — any bold, italic or strikethrough
 * letter, or a size other than the text's own. An empty text has nothing to lose.
 */
export const nodeTextStyled = (node: DiagramNode, part: NodeStyledPart): boolean => {
  const m = defaultTextPx(node.data.shape, part);
  return offPlain(textRuns(NODE_TEXT[part](node.data) ?? "", node.data.textStyles?.[part], m), m);
};

export const edgeTextStyled = (edge: DiagramEdge, part: EdgeStyledPart): boolean => {
  const m = defaultTextPx("edge", part);
  return offPlain(textRuns(edge.data?.[part] ?? "", edge.data?.textStyles?.[part], m), m);
};

/**
 * Whether a flowchart name loses some of its style (#282): its bold and
 * italic go in a Markdown string and its whole size in its `style` line, but
 * strikethrough, a word's own size, and bold and italic that overlap where
 * Markdown cannot write them have nowhere to go.
 */
export const nameStyleLost = (node: DiagramNode): boolean => {
  const style = node.data.textStyles?.label;
  const m = defaultTextPx(node.data.shape, "label");
  const whole = sizePx(normalizeTextSize(style?.size), m);
  return (
    textRuns(node.data.label, style, m).some((line) =>
      line.runs.some((r) => r.strike || r.px !== whole),
    ) || flowchartMarkdown(node.data.label, style, "")?.lost === true
  );
};
