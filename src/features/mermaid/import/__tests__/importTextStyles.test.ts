import { beforeAll, describe, expect, it } from "vitest";

import type { AgentOp } from "../../../../shared/lib/types";
import { parseMermaid } from "../parseMermaid";

beforeAll(() => {
  // jsdom has no CSS.supports; mermaid asks it about colours
  if (!window.CSS) Object.defineProperty(window, "CSS", { value: {}, configurable: true });
  Object.assign(window.CSS, { supports: () => true });
});

type AddNode = Extract<AgentOp, { op: "add_node" }>["node"] & { textStyles?: unknown };
type AddEdge = Extract<AgentOp, { op: "add_edge" }>["edge"] & { textStyles?: unknown };

/** real mermaid parses it; the ops it gives, by label */
const planOf = async (code: string) => {
  const { ops } = await parseMermaid(code);
  const nodes = ops.flatMap((o) => (o.op === "add_node" ? [o.node as AddNode] : []));
  const edges = ops.flatMap((o) => (o.op === "add_edge" ? [o.edge as AddEdge] : []));
  const node = (label: string) => {
    const n = nodes.find((x) => x.label === label);
    if (!n) throw new Error(`no node "${label}" in ${nodes.map((x) => x.label).join(", ")}`);
    return n;
  };
  return { nodes, edges, node };
};

describe("Mermaid paste reads Markdown strings as bold and italic (#282)", () => {
  it("A bold word, an italic name — markers gone, styles on the name", async () => {
    const { node } = await planOf(
      'flowchart LR\n  a["`**Payments** service`"] --> b("`*Ready*`")\n  c{"`__Check__ _it_`"}',
    );
    expect(node("Payments service").textStyles).toEqual({
      label: { spans: [{ from: 0, to: 8, bold: true }] },
    });
    expect(node("Ready").textStyles).toEqual({ label: { italic: true } });
    expect(node("Ready").shape).toBe("rounded");
    expect(node("Check it").textStyles).toEqual({
      label: {
        spans: [
          { from: 0, to: 5, bold: true },
          { from: 6, to: 8, italic: true },
        ],
      },
    });
  });

  it("A plain quoted string keeps its asterisks as text", async () => {
    const { node } = await planOf('flowchart LR\n  a["plain **not md**"]');
    expect(node("plain **not md**").textStyles).toBeUndefined();
  });

  it("A Markdown string with no marks gives the text and no style", async () => {
    const { node } = await planOf('flowchart LR\n  a["`Just #quot;words#quot;`"]');
    expect(node('Just "words"').textStyles).toBeUndefined();
  });

  it("A frame's Markdown title and a line's Markdown label are read too", async () => {
    const { node, edges } = await planOf(
      'flowchart LR\n  a -->|"`**calls** it`"| b\n  subgraph F["`*Backend*`"]\n    a\n  end',
    );
    expect(node("Backend").textStyles).toEqual({ label: { italic: true } });
    expect(edges[0]).toMatchObject({
      label: "calls it",
      textStyles: { label: { spans: [{ from: 0, to: 5, bold: true }] } },
    });
  });
});

describe("Mermaid paste reads a style line's font-size as the name's size (#282, #274 D13)", () => {
  it("px becomes the name's whole size, beside its colour", async () => {
    const { node } = await planOf(
      "flowchart LR\n  a[Big] --> b[Huge]\n  style a fill:#EEE9F8,stroke:#5B3DB5,color:#1A1A1A,font-size:16px\n  style b font-size:20px",
    );
    expect(node("Big")).toMatchObject({ color: "violet", textStyles: { label: { size: 16 } } });
    expect(node("Huge").textStyles).toEqual({ label: { size: 20 } });
  });

  it("Bold from the string and size from the style line are one style", async () => {
    const { node } = await planOf('flowchart LR\n  a["`**Pay** now`"]\n  style a font-size:16px');
    expect(node("Pay now").textStyles).toEqual({
      label: { size: 16, spans: [{ from: 0, to: 3, bold: true }] },
    });
  });

  it("A classDef's font-size counts, as its fill does", async () => {
    const { node } = await planOf("flowchart LR\n  a[Tagged]:::big\n  classDef big font-size:22px");
    expect(node("Tagged").textStyles).toEqual({ label: { size: 22 } });
  });

  it("Sizes are made sound: whole px within 8–96, the shape's own size is none, other units are ignored", async () => {
    const { node } = await planOf(
      [
        "flowchart LR",
        "  a[Tiny] --- b[Giant] --- c[Same] --- d[Em] --- e[Odd]",
        '  t@{ shape: text, label: "Note" }',
        "  style a font-size:3px",
        "  style b font-size:200px",
        "  style c font-size:12px",
        "  style d font-size:2em",
        "  style e font-size:14.6px",
        "  style t font-size:13px",
      ].join("\n"),
    );
    expect(node("Tiny").textStyles).toEqual({ label: { size: 8 } });
    expect(node("Giant").textStyles).toEqual({ label: { size: 96 } });
    expect(node("Same").textStyles).toBeUndefined();
    expect(node("Em").textStyles).toBeUndefined();
    expect(node("Odd").textStyles).toEqual({ label: { size: 15 } });
    // a text shape's own size is 13, not a box's 12
    expect(node("Note").textStyles).toBeUndefined();
  });

  it("A subgraph's style line sizes its frame's title", async () => {
    const { node } = await planOf(
      "flowchart LR\n  subgraph F[Backend]\n    a[API]\n  end\n  style F font-size:20px",
    );
    expect(node("Backend").textStyles).toEqual({ label: { size: 20 } });
    expect(node("API").textStyles).toBeUndefined();
  });
});
