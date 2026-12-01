import { describe, expect, it } from "vitest";

import { makeDoc, makeEdge, makeNode } from "../../../shared/lib/__tests__/testFixtures";
import type { EdgeTextStyles, NodeTextStyles } from "../../../shared/lib/textStyle";
import type { DiagramEdge, DiagramNode, ShapeNodeData } from "../../../shared/lib/types";
import { toMermaid } from "../markdown";
import { omittedFrom } from "../mermaidNotes";

/** a node with text styles, and any other data it needs */
const styled = (
  node: DiagramNode,
  textStyles: NodeTextStyles,
  extra: Partial<ShapeNodeData> = {},
): DiagramNode => ({ ...node, data: { ...node.data, ...extra, textStyles } });

const styledEdge = (edge: DiagramEdge, textStyles: EdgeTextStyles): DiagramEdge => ({
  ...edge,
  data: { ...edge.data!, textStyles },
});

const line = (code: string, start: string): string | undefined =>
  code.split("\n").find((l) => l.trimStart().startsWith(start));

describe("Flowchart names carry bold and italic as Markdown strings (#282)", () => {
  it("A bold word is a Markdown string with the word in **", () => {
    const doc = makeDoc(
      [
        styled(makeNode({ id: "a", label: "Payments service", shape: "rect" }), {
          label: { spans: [{ from: 0, to: 8, bold: true }] },
        }),
      ],
      [],
    );
    expect(line(toMermaid(doc), "a[")).toBe('    a["`**Payments** service`"]');
  });

  it("A name italic as a whole is one * pair, in the shape's own brackets", () => {
    const doc = makeDoc(
      [
        styled(makeNode({ id: "q", label: "Ready?", shape: "diamond" }), {
          label: { italic: true },
        }),
      ],
      [],
    );
    expect(line(toMermaid(doc), "q{")).toBe('    q{"`*Ready?*`"}');
  });

  it("Bold and italic nest — the one that lasts longer is outside, written with _", () => {
    const doc = makeDoc(
      [
        styled(makeNode({ id: "a", label: "Pay now", shape: "rect" }), {
          label: { italic: true, spans: [{ from: 4, to: 7, bold: true }] },
        }),
        // Mermaid's Markdown reader loses an italic name with a bold word right before a particle
        styled(makeNode({ id: "k", label: "결제 서비스는", shape: "rect", y: 100 }), {
          label: { italic: true, spans: [{ from: 3, to: 6, bold: true }] },
        }),
      ],
      [],
    );
    const code = toMermaid(doc);
    expect(line(code, "a[")).toBe('    a["`_Pay **now**_`"]');
    expect(line(code, "k[")).toBe('    k["`_결제 **서비스**는_`"]');
    expect(omittedFrom(code)).toEqual([]);
  });

  it("A mark that starts inside a word keeps * — and marks inside it Markdown cannot read are noted", () => {
    const doc = makeDoc(
      [
        // bold on "Pay" inside the word: no _ there
        styled(makeNode({ id: "a", label: "Payments", shape: "rect" }), {
          label: { spans: [{ from: 0, to: 3, bold: true }] },
        }),
        // italic from inside "Payments", bold "A" against "PI": Mermaid would draw stray *
        styled(makeNode({ id: "b", label: "Payments API", shape: "rect", y: 100 }), {
          label: {
            spans: [
              { from: 7, to: 11, italic: true },
              { from: 9, to: 10, bold: true },
            ],
          },
        }),
      ],
      [],
    );
    const code = toMermaid(doc);
    expect(line(code, "a[")).toBe('    a["`**Pay**ments`"]');
    expect(line(code, "b[")).toBe('    b["`Payment*s AP*I`"]');
    expect(omittedFrom(code)).toEqual(["text styles"]);
  });

  it("Overlapping marks that change between two letters keep the first; the rest is noted", () => {
    const doc = makeDoc(
      [
        styled(makeNode({ id: "a", label: "Payments", shape: "rect" }), {
          label: {
            spans: [
              { from: 0, to: 5, bold: true },
              { from: 3, to: 8, italic: true },
            ],
          },
        }),
        // with a space between, the italic opens again after it
        styled(makeNode({ id: "b", label: "Pay now", shape: "rect", y: 100 }), {
          label: {
            spans: [
              { from: 0, to: 3, bold: true },
              { from: 1, to: 7, italic: true },
            ],
          },
        }),
      ],
      [],
    );
    const code = toMermaid(doc);
    expect(line(code, "a[")).toBe('    a["`**Pay*me***nts`"]');
    expect(line(code, "b[")).toBe('    b["`__P*ay*__ *now*`"]');
    expect(omittedFrom(code)).toEqual(["text styles"]);
  });

  it("A space at the edge of a styled stretch stays outside the marks", () => {
    const doc = makeDoc(
      [
        styled(makeNode({ id: "a", label: "Pay now", shape: "rect" }), {
          label: { spans: [{ from: 0, to: 4, bold: true }] },
        }),
      ],
      [],
    );
    expect(line(toMermaid(doc), "a[")).toBe('    a["`**Pay** now`"]');
  });

  it("Markdown's own characters, quotes, backticks and tags in a styled name are entities", () => {
    const doc = makeDoc(
      [
        styled(makeNode({ id: "a", label: 'a_b *c* `d` "e" <f> \\g', shape: "rect" }), {
          label: { spans: [{ from: 0, to: 3, bold: true }] },
        }),
      ],
      [],
    );
    expect(line(toMermaid(doc), "a[")).toBe(
      '    a["`**a#95;b** #42;c#42; #96;d#96; #quot;e#quot; #60;f#62; #92;g`"]',
    );
  });

  it("Punctuation next to a mark is an entity, so Markdown still sees where it starts", () => {
    const doc = makeDoc(
      [
        styled(makeNode({ id: "a", label: "call(x) now", shape: "rect" }), {
          label: { spans: [{ from: 4, to: 7, bold: true }] },
        }),
      ],
      [],
    );
    // the ")" before a space needs nothing — a mark may close there
    expect(line(toMermaid(doc), "a[")).toBe('    a["`call**#40;x)** now`"]');
  });

  it("The badge and the description follow the styled name as plain text", () => {
    const doc = makeDoc(
      [
        styled(
          makeNode({ id: "a", label: "Auth", shape: "rect" }),
          { label: { bold: true } },
          { badge: "API", description: "Signs *in*" },
        ),
      ],
      [],
    );
    expect(line(toMermaid(doc), "a[")).toBe('    a["`**Auth** [API]<br/>Signs #42;in#42;`"]');
  });

  it("Each line of a styled name closes its own marks", () => {
    const doc = makeDoc(
      [
        styled(makeNode({ id: "a", label: "One\nTwo", shape: "rect" }), {
          label: { bold: true },
        }),
      ],
      [],
    );
    expect(line(toMermaid(doc), "a[")).toBe('    a["`**One**<br/>**Two**`"]');
  });

  it("A frame's bold title is a Markdown string too", () => {
    const frame = styled(
      makeNode({
        id: "f",
        label: "Backend",
        shape: "frame",
        x: -50,
        y: -50,
        width: 400,
        height: 300,
      }),
      { label: { bold: true } },
    );
    const doc = makeDoc([frame, makeNode({ id: "a", label: "API", shape: "rect" })], []);
    expect(line(toMermaid(doc), "subgraph")).toBe('    subgraph f["`**Backend**`"]');
  });

  it("A name with no bold or italic keeps the plain string — size or strikethrough alone change nothing there", () => {
    const doc = makeDoc(
      [
        styled(makeNode({ id: "a", label: "Plain", shape: "rect" }), {
          label: { size: "L", strike: true },
        }),
        styled(makeNode({ id: "b", label: "Gap here", shape: "rect", y: 100 }), {
          label: { spans: [{ from: 3, to: 4, bold: true }] },
        }),
      ],
      [],
    );
    const code = toMermaid(doc);
    expect(line(code, "a[")).toBe('    a["Plain"]');
    expect(line(code, "b[")).toBe('    b["Gap here"]');
  });
});

describe("A name's whole size goes in its style line (#282, #274 D13)", () => {
  it("A coloured shape takes font-size on the same line as its colour", () => {
    const doc = makeDoc(
      [
        styled(makeNode({ id: "a", label: "Big", shape: "rect", color: "violet" }), {
          label: { size: "L" },
        }),
      ],
      [],
    );
    expect(line(toMermaid(doc), "style a")).toBe(
      "    style a fill:#EEE9F8,stroke:#5B3DB5,color:#1A1A1A,font-size:16px",
    );
  });

  it("A mono shape gets a line with the size alone", () => {
    const doc = makeDoc(
      [
        styled(makeNode({ id: "a", label: "Big", shape: "rect", color: "mono" }), {
          label: { size: 20 },
        }),
      ],
      [],
    );
    expect(line(toMermaid(doc), "style a")).toBe("    style a font-size:20px");
  });

  it("A step is px from the shape's own size — a text shape's M is 13", () => {
    const doc = makeDoc(
      [
        styled(makeNode({ id: "t", label: "Note", shape: "text", color: "mono" }), {
          label: { size: "XL" },
        }),
      ],
      [],
    );
    expect(line(toMermaid(doc), "style t")).toBe("    style t font-size:26px");
  });

  it("The shape's own size, as a step or as px, writes no size", () => {
    const doc = makeDoc(
      [
        styled(makeNode({ id: "a", label: "A", shape: "rect", color: "mono" }), {
          label: { size: "M" },
        }),
        styled(makeNode({ id: "b", label: "B", shape: "rect", color: "mono", y: 100 }), {
          label: { size: 12 },
        }),
      ],
      [],
    );
    expect(toMermaid(doc)).not.toContain("style");
  });

  it("A frame's title size goes in its subgraph's style line", () => {
    const frame = styled(
      makeNode({
        id: "f",
        label: "Backend",
        shape: "frame",
        color: "mono",
        x: -50,
        y: -50,
        width: 400,
        height: 300,
      }),
      { label: { size: "S" } },
    );
    const doc = makeDoc([frame, makeNode({ id: "a", label: "API", shape: "rect" })], []);
    expect(line(toMermaid(doc), "style f")).toBe("    style f font-size:10px");
  });
});

describe("Text styles a Mermaid export cannot write are noted once (#282)", () => {
  const note = (nodes: DiagramNode[], edges: DiagramEdge[] = []) =>
    omittedFrom(toMermaid(makeDoc(nodes, edges)));

  it("Bold, italic and a whole size in a flowchart need no note", () => {
    expect(
      note([
        styled(makeNode({ id: "a", label: "Pay now", shape: "rect" }), {
          label: { size: "L", italic: true, spans: [{ from: 0, to: 3, bold: true }] },
        }),
      ]),
    ).toEqual([]);
  });

  it("Strikethrough, a word's own size, a description's style and a line label's style are noted", () => {
    const a = makeNode({ id: "a", label: "Old name", shape: "rect" });
    expect(note([styled(a, { label: { strike: true } })])).toEqual(["text styles"]);
    expect(note([styled(a, { label: { spans: [{ from: 0, to: 3, size: "XL" }] } })])).toEqual([
      "text styles",
    ]);
    expect(
      note([styled(a, { description: { italic: true } }, { description: "More words" })]),
    ).toEqual(["text styles"]);
    const b = makeNode({ id: "b", label: "B", shape: "rect", y: 200 });
    const e = makeEdge({ id: "e", source: "a", target: "b", label: "calls" });
    expect(note([a, b], [styledEdge(e, { label: { bold: true } })])).toEqual(["text styles"]);
  });

  it("Several styled texts make one note", () => {
    const a = styled(makeNode({ id: "a", label: "A", shape: "rect" }), { label: { strike: true } });
    const b = styled(makeNode({ id: "b", label: "B", shape: "rect", y: 200 }), {
      label: { strike: true },
    });
    const code = toMermaid(makeDoc([a, b], []));
    expect(code.match(/text styles/g)).toHaveLength(1);
  });

  it("A style on a text the export does not write, or on an empty one, is not noted", () => {
    const withMembers = styled(
      makeNode({ id: "c", label: "Order", shape: "class" }),
      { attributes: { bold: true } },
      { attributes: ["+id: string"] },
    );
    const box = makeNode({ id: "a", label: "A", shape: "rect", y: 300 });
    // in a flowchart a class keeps only its name — the members go with "class members"
    expect(note([withMembers, box])).toEqual(["class members"]);
    expect(note([styled(box, { description: { bold: true } })])).toEqual([]);
  });

  it("A class diagram notes styled names, members and relation labels", () => {
    const a = makeNode({ id: "a", label: "Order", shape: "class" });
    const b = makeNode({ id: "b", label: "Item", shape: "class", x: 300 });
    expect(note([a, b])).toEqual([]);
    expect(note([styled(a, { label: { bold: true } }), b])).toEqual(["text styles"]);
    expect(
      note([styled(a, { methods: { italic: true } }, { methods: ["+total(): number"] }), b]),
    ).toEqual(["text styles"]);
    const e = { ...makeEdge({ id: "e", source: "a", target: "b" }) };
    e.data = { ...e.data!, labelEnd: "1..*" };
    expect(note([a, b], [styledEdge(e, { labelEnd: { size: "L" } })])).toEqual(["text styles"]);
  });

  it("An ERD notes styled entity names and columns", () => {
    const a = makeNode({ id: "a", label: "users", shape: "entity", color: "mono" });
    expect(note([styled(a, { label: { italic: true } })])).toEqual(["text styles"]);
    expect(note([styled(a, { columns: { bold: true } }, { columns: ["id uuid PK"] })])).toEqual([
      "text styles",
    ]);
    expect(note([a])).toEqual([]);
  });

  it("A sequence diagram notes styled participants and messages", () => {
    const lifeline = (id: string, x: number): DiagramNode => ({
      ...makeNode({
        id,
        label: id.toUpperCase(),
        shape: "lifeline",
        color: "mono",
        x,
        width: 120,
        height: 360,
      }),
    });
    const a = lifeline("a", 0);
    const b = lifeline("b", 300);
    const m = makeEdge({
      id: "m",
      source: "a",
      target: "b",
      label: "hello",
      sourceHandle: "right-20",
      targetHandle: "left-20",
    });
    expect(note([a, b], [m])).toEqual([]);
    expect(note([styled(a, { label: { bold: true } }), b], [m])).toEqual(["text styles"]);
    expect(note([a, b], [styledEdge(m, { label: { italic: true } })])).toEqual(["text styles"]);
  });
});
