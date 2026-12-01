import { describe, expect, it } from "vitest";

import { effectiveMarkerEnd, effectiveMarkerStart } from "../../../../shared/lib/edgeUtils";
import { scratchDiagramStore } from "../../../../shared/lib/store";
import { frameContents } from "../../../../shared/lib/store/frames";
import {
  defaultTextPx,
  type NodeTextStyles,
  normalizeTextStyle,
  sizePx,
  type TextStyle,
} from "../../../../shared/lib/textStyle";
import type { AgentOp, DiagramEdge, DiagramNode } from "../../../../shared/lib/types";
import { toMermaid } from "../../../export/markdown";
import { buildFragment } from "../buildFragment";
import { parseMermaid } from "../parseMermaid";

/** a document as an agent would draw it */
const docOf = (ops: AgentOp[]) => {
  const store = scratchDiagramStore();
  const { errors } = store.getState().applyOps(ops);
  expect(errors).toEqual([]);
  const { nodes, edges } = store.getState();
  return { version: 1 as const, title: "t", nodes, edges };
};

/** what must survive the trip: shapes by label, edges by their ends' labels */
const signature = (nodes: DiagramNode[], edges: DiagramEdge[]) => {
  const label = (id: string) => nodes.find((n) => n.id === id)?.data.label;
  return {
    nodes: nodes
      .map((n) => ({
        shape: n.data.shape,
        label: n.data.label,
        color: n.data.color,
        icon: n.data.icon,
        stereotype: n.data.stereotype,
        isAbstract: n.data.isAbstract,
        attributes: n.data.attributes,
        methods: n.data.methods,
        columns: n.data.columns,
        frames: n.data.shape === "frame" ? frameContents(nodes, n).map(label).sort() : undefined,
      }))
      .sort((a, b) => a.label.localeCompare(b.label)),
    edges: edges
      .map((e) => ({
        ends: [label(e.source), label(e.target)],
        label: e.data?.label || undefined,
        labelStart: e.data?.labelStart || undefined,
        labelEnd: e.data?.labelEnd || undefined,
        variant: e.data?.variant,
        markerStart: effectiveMarkerStart(e.data),
        markerEnd: effectiveMarkerEnd(e.data),
      }))
      .sort((a, b) => a.ends.join().localeCompare(b.ends.join())),
  };
};

const roundTrip = async (ops: AgentOp[]) => {
  const doc = docOf(ops);
  const back = buildFragment(await parseMermaid(toMermaid(doc)));
  return { before: signature(doc.nodes, doc.edges), after: signature(back.nodes, back.edges) };
};

describe("Pasting exported Mermaid back gives the same diagram (#200)", () => {
  it("flowchart — shapes, labels, colors, icons, lines, frames", async () => {
    const { before, after } = await roundTrip([
      { op: "add_node", node: { id: "s", label: "Start", shape: "ellipse", x: 0, y: 0 } },
      {
        op: "add_node",
        node: { id: "q", label: 'Is "it" <ok>?', shape: "diamond", color: "amber", x: 0, y: 150 },
      },
      { op: "add_node", node: { id: "d", label: "Orders DB", shape: "cylinder", x: 300, y: 150 } },
      {
        op: "add_node",
        node: { id: "w", label: "Web", shape: "icon", icon: "server", x: 300, y: 0 },
      },
      {
        op: "add_node",
        node: { id: "p", label: "Two\nlines", shape: "parallelogram", color: "blue", x: 0, y: 300 },
      },
      { op: "add_node", node: { id: "h", label: "Hex", shape: "hexagon", x: 300, y: 300 } },
      { op: "add_node", node: { id: "r", label: "Round", shape: "rounded", x: 600, y: 300 } },
      { op: "add_edge", edge: { source: "s", target: "q", markerEnd: "arrow" } },
      {
        op: "add_edge",
        edge: { source: "q", target: "d", label: "yes", variant: "dashed", markerEnd: "arrow" },
      },
      {
        op: "add_edge",
        edge: { source: "q", target: "p", label: "no", markerStart: "arrow", markerEnd: "arrow" },
      },
      { op: "add_edge", edge: { source: "w", target: "d", markerEnd: "none" } },
      { op: "add_edge", edge: { source: "h", target: "r", markerEnd: "arrow" } },
      {
        op: "add_node",
        node: {
          id: "f",
          label: "Backend",
          shape: "frame",
          x: 260,
          y: 260,
          width: 560,
          height: 160,
        },
      },
    ]);
    expect(after).toEqual(before);
  });

  it("classDiagram — members, stereotypes, abstract, relationships, multiplicity", async () => {
    const { before, after } = await roundTrip([
      { op: "add_node", node: { id: "a", label: "Animal", shape: "class", x: 0, y: 0 } },
      {
        op: "update_node",
        id: "a",
        set: { isAbstract: true, attributes: ["# name: string"], methods: ["+ speak(): void"] },
      },
      {
        op: "add_node",
        node: { id: "d", label: "Dog", shape: "class", color: "green", x: 0, y: 200 },
      },
      { op: "update_node", id: "d", set: { methods: ["+ fetch(ball: Ball<T>): bool"] } },
      { op: "add_node", node: { id: "i", label: "Pet", shape: "class", x: 300, y: 0 } },
      { op: "update_node", id: "i", set: { stereotype: "interface" } },
      { op: "add_node", node: { id: "t", label: "Tail", shape: "class", x: 0, y: 400 } },
      { op: "add_node", node: { id: "o", label: "Owner", shape: "class", x: 300, y: 200 } },
      {
        op: "add_edge",
        edge: { source: "a", target: "d", markerStart: "triangle", markerEnd: "none" },
      },
      {
        op: "add_edge",
        edge: {
          source: "i",
          target: "d",
          variant: "dashed",
          markerStart: "triangle",
          markerEnd: "none",
        },
      },
      {
        op: "add_edge",
        edge: {
          source: "d",
          target: "t",
          markerStart: "diamond",
          markerEnd: "none",
          labelStart: "1",
          labelEnd: "1",
          label: "has",
        },
      },
      {
        op: "add_edge",
        edge: {
          source: "o",
          target: "d",
          markerStart: "diamond-open",
          markerEnd: "open",
          labelEnd: "0..*",
        },
      },
    ]);
    expect(after).toEqual(before);
  });

  it("erDiagram — columns, keys, crow's feet, identifying/non-identifying", async () => {
    const { before, after } = await roundTrip([
      {
        op: "add_node",
        node: {
          id: "c",
          label: "Customer",
          shape: "entity",
          columns: ["id uuid PK", "email text UK"],
          x: 0,
          y: 0,
        },
      },
      {
        op: "add_node",
        node: {
          id: "o",
          label: "Order",
          shape: "entity",
          columns: ["id uuid PK", "customer_id uuid FK", "total numeric"],
          x: 300,
          y: 0,
        },
      },
      {
        op: "add_node",
        node: {
          id: "l",
          label: "Line",
          shape: "entity",
          columns: ["order_id uuid PK,FK"],
          x: 600,
          y: 0,
        },
      },
      {
        op: "add_edge",
        edge: {
          source: "c",
          target: "o",
          markerStart: "one",
          markerEnd: "zero-many",
          label: "places",
        },
      },
      {
        op: "add_edge",
        edge: {
          source: "o",
          target: "l",
          markerStart: "zero-one",
          markerEnd: "one-many",
          variant: "dashed",
        },
      },
    ]);
    expect(after).toEqual(before);
  });

  it("sequenceDiagram — participant order, messages, replies, self messages, activation bars, destruction", async () => {
    const doc = docOf([
      {
        op: "add_node",
        node: { id: "u", label: "User", shape: "lifeline", x: 0, y: 0, height: 500 },
      },
      {
        op: "add_node",
        node: { id: "s", label: "Server", shape: "lifeline", x: 220, y: 0, height: 500 },
      },
      {
        op: "add_node",
        node: { id: "d", label: "DB", shape: "lifeline", x: 440, y: 0, height: 500 },
      },
      { op: "add_message", message: { from: "u", to: "s", y: 100, label: "login" } },
      { op: "add_message", message: { from: "s", to: "d", y: 150, label: "query" } },
      {
        op: "add_message",
        message: {
          from: "d",
          to: "s",
          y: 200,
          label: "rows",
          variant: "dashed",
          markerEnd: "open",
        },
      },
      { op: "add_message", message: { from: "s", to: "s", y: 250, label: "check" } },
      {
        op: "add_message",
        message: { from: "s", to: "u", y: 320, label: "ok", variant: "dashed", markerEnd: "open" },
      },
      { op: "add_activation", lifeline: "s", y0: 95, y1: 330 },
      { op: "update_node", id: "d", set: { destroyY: 220 } },
    ]);
    const back = buildFragment(await parseMermaid(toMermaid(doc)));
    const lifelines = (nodes: DiagramNode[]) =>
      nodes
        .filter((n) => n.data.shape === "lifeline")
        .sort((a, b) => a.position.x - b.position.x)
        .map((n) => ({
          label: n.data.label,
          bars: n.data.activations?.length ?? 0,
          destroyed: n.data.destroyY !== undefined,
        }));
    expect(lifelines(back.nodes)).toEqual(lifelines(doc.nodes));
    const messages = (nodes: DiagramNode[], edges: DiagramEdge[]) =>
      signature(nodes, edges).edges.sort((a, b) => (a.label ?? "").localeCompare(b.label ?? ""));
    expect(messages(back.nodes, back.edges)).toEqual(messages(doc.nodes, doc.edges));
  });
});

describe("Pasting exported Mermaid back gives the same text styles (#282)", () => {
  /** a name's style as it draws: a step read as the px it is for that shape */
  const drawn = (n: DiagramNode) => {
    const style = n.data.textStyles?.label;
    if (!style) return undefined;
    const { size, ...marks } = style;
    return size === undefined
      ? marks
      : { ...marks, px: sizePx(size, defaultTextPx(n.data.shape, "label")) };
  };
  const styles = (nodes: DiagramNode[]) =>
    Object.fromEntries(nodes.map((n) => [n.data.label, drawn(n)]));

  it("flowchart — a coloured frame keeps its colour", async () => {
    const { before, after } = await roundTrip([
      { op: "add_node", node: { id: "a", label: "Api", shape: "rect", x: 0, y: 0 } },
      {
        op: "add_node",
        node: {
          id: "f",
          label: "Edge",
          shape: "frame",
          color: "teal",
          x: -40,
          y: -40,
          width: 300,
          height: 300,
        },
      },
    ]);
    expect(after.nodes.find((n) => n.label === "Edge")?.color).toBe("teal");
    expect(after).toEqual(before);
  });

  it("flowchart — a bold word, an italic name, sized names and a bold frame title", async () => {
    const doc = docOf([
      { op: "add_node", node: { id: "p", label: "Payments service", shape: "rect", x: 0, y: 0 } },
      { op: "add_node", node: { id: "q", label: "Ready?", shape: "diamond", x: 0, y: 150 } },
      {
        op: "add_node",
        node: { id: "b", label: "Big one", shape: "rect", color: "blue", x: 300, y: 0 },
      },
      { op: "add_node", node: { id: "h", label: "Huge", shape: "text", x: 300, y: 150 } },
      { op: "add_node", node: { id: "m", label: "Plain", shape: "rect", x: 600, y: 0 } },
      { op: "add_edge", edge: { source: "p", target: "q", markerEnd: "arrow" } },
      { op: "add_edge", edge: { source: "b", target: "h", markerEnd: "arrow" } },
      {
        op: "add_node",
        node: { id: "f", label: "Edge", shape: "frame", x: -40, y: -40, width: 300, height: 300 },
      },
    ]);
    const given: Record<string, NodeTextStyles> = {
      p: { label: { spans: [{ from: 0, to: 8, bold: true }] } },
      q: { label: { italic: true } },
      b: { label: { size: 20, spans: [{ from: 0, to: 3, italic: true }] } },
      h: { label: { size: "L" } },
      f: { label: { bold: true } },
    };
    doc.nodes = doc.nodes.map((n) =>
      given[n.id] ? { ...n, data: { ...n.data, textStyles: given[n.id] } } : n,
    );
    const back = buildFragment(await parseMermaid(toMermaid(doc)));
    expect(styles(back.nodes)).toEqual(styles(doc.nodes));
    expect(styles(back.nodes)).toMatchObject({
      "Payments service": { spans: [{ from: 0, to: 8, bold: true }] },
      Huge: { px: 17 },
      Plain: undefined,
    });
  });
});

describe("Bold and italic come back through Mermaid's own parser as they went (#282)", () => {
  const cases: [string, TextStyle][] = [
    ["Payments service", { spans: [{ from: 0, to: 8, bold: true }] }],
    ["결제 서비스는", { italic: true, spans: [{ from: 3, to: 6, bold: true }] }],
    ["Pay now", { italic: true, spans: [{ from: 4, to: 7, bold: true }] }],
    ["Payments", { spans: [{ from: 0, to: 3, bold: true }] }],
    ["call(x) now", { spans: [{ from: 4, to: 7, bold: true }] }],
    ['Is "it" <ok>?', { spans: [{ from: 3, to: 7, italic: true }] }],
    ["snake_case *star*", { spans: [{ from: 0, to: 10, bold: true }] }],
    ["Two\nlines here", { spans: [{ from: 4, to: 9, bold: true }] }],
    ["C# rocks", { spans: [{ from: 0, to: 2, bold: true }] }],
    ["Ready?", { italic: true }],
    ["(beta) build", { spans: [{ from: 0, to: 6, italic: true }] }],
    ["a\\b `c`", { bold: true, italic: true }],
  ];

  it.each(cases)("%j", async (label, style) => {
    const doc = docOf([{ op: "add_node", node: { id: "a", label, shape: "rect", x: 0, y: 0 } }]);
    doc.nodes = doc.nodes.map((n) => ({ ...n, data: { ...n.data, textStyles: { label: style } } }));
    const code = toMermaid(doc);
    expect(code).not.toContain("%% omitted");
    const [back] = buildFragment(await parseMermaid(code)).nodes;
    expect(back?.data.label).toBe(label);
    expect(back?.data.textStyles?.label).toEqual(normalizeTextStyle(label, style));
  });
});
