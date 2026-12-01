import { describe, expect, it } from "vitest";

import { CLASS_MEMBER_FONT, CLASS_ROW_H, classNodeHeight } from "../../../shared/lib/classShape";
import { ENTITY_COLUMN_FONT } from "../../../shared/lib/entityShape";
import { PILL, pillSize } from "../../../shared/lib/labelPill";
import { fragmentGuardBand, frameTitleBand, iconLabelBand } from "../../../shared/lib/nodeLayout";
import { FRAGMENT_GUARD, ICON_LABEL_H, SURFACE_LIGHT } from "../../../shared/lib/palette";
import { useDiagramStore } from "../../../shared/lib/store";
import type { TextStyle } from "../../../shared/lib/textStyle";
import type { DiagramDoc } from "../../../shared/lib/types";
import { renderVectorSvg } from "../vectorSvg";

/**
 * The vector SVG draws styled text as the canvas does (#282): runs as
 * `<tspan>`s with their size, weight, slant and strikethrough; lines as tall
 * as their biggest letter; bands and pills grown with the text. PNG export,
 * Home thumbnails and the MCP view all draw through it.
 */
const parse = (svg: string) => new DOMParser().parseFromString(svg, "image/svg+xml");

const docFrom = (ops: unknown[]): DiagramDoc => {
  useDiagramStore.getState().loadDoc({ version: 1, title: "t", nodes: [], edges: [] }, null);
  const result = useDiagramStore.getState().applyOps(ops as never, true);
  if (result.errors.length) throw new Error(result.errors.join("; "));
  return useDiagramStore.getState().toDoc();
};

const draw = (ops: unknown[], options = {}) => parse(renderVectorSvg(docFrom(ops), options));

/** the `<text>` whose words are `words` */
const textOf = (dom: Document, words: string) =>
  [...dom.querySelectorAll("text")].find((t) => t.textContent === words);
const tspanOf = (el: Element | undefined, words: string) =>
  [...(el?.querySelectorAll("tspan") ?? [])].find(
    (t) => t.textContent === words && t.children.length === 0,
  );

// "Charges cards": "cards" bold and XL
const bigWord = { spans: [{ from: 8, to: 13, bold: true, size: "XL" }] };

describe("styled names and descriptions as tspans (#282)", () => {
  it("a bold XL word in a name: a run with its size and weight, on a line centred by its biggest letter", () => {
    const dom = draw([
      {
        op: "add_node",
        node: {
          id: "a",
          label: "Charges cards",
          shape: "rect",
          x: 0,
          y: 0,
          width: 200,
          height: 84,
          textStyles: { label: bigWord },
        },
      },
    ]);
    const text = textOf(dom, "Charges cards")!;
    expect(text.getAttribute("font-size")).toBe("12");
    expect(text.getAttribute("xml:space")).toBe("preserve");
    const word = tspanOf(text, "cards")!;
    expect(word.getAttribute("font-size")).toBe("24");
    expect(word.getAttribute("font-weight")).toBe("700");
    const rest = tspanOf(text, "Charges ")!;
    expect(rest.getAttribute("font-size")).toBeNull();
    // the line: centred on the box, its baseline set by its biggest letter
    const line = word.parentElement!;
    expect(Number(line.getAttribute("y"))).toBeCloseTo(42);
    expect(Number(line.getAttribute("dy"))).toBeCloseTo(0.35 * 24);
  });

  it("a description's runs at its own size, italic and struck words marked", () => {
    const dom = draw([
      {
        op: "add_node",
        node: {
          id: "a",
          label: "Pay",
          description: "Charges cards now",
          shape: "rect",
          x: 0,
          y: 0,
          width: 240,
          height: 120,
          textStyles: {
            description: {
              spans: [
                { from: 8, to: 13, size: "XL" },
                { from: 14, to: 17, italic: true, strike: true },
              ],
            },
          },
        },
      },
    ]);
    const text = textOf(dom, "Charges cards now")!;
    expect(text.getAttribute("font-size")).toBe("11");
    expect(tspanOf(text, "cards")?.getAttribute("font-size")).toBe("22");
    const now = tspanOf(text, "now")!;
    expect(now.getAttribute("font-style")).toBe("italic");
    expect(now.getAttribute("text-decoration")).toBe("line-through");
    // the label is untouched — plain, as before
    expect(textOf(dom, "Pay")?.querySelector("tspan")?.children.length).toBe(0);
  });

  it("a whole size alone is plain text at that size — no runs", () => {
    const dom = draw([
      {
        op: "add_node",
        node: {
          id: "a",
          label: "Orders",
          shape: "rect",
          x: 0,
          y: 0,
          textStyles: { label: { size: "L" } },
        },
      },
    ]);
    const text = textOf(dom, "Orders")!;
    expect(text.getAttribute("font-size")).toBe("16");
    expect(text.querySelectorAll("tspan")).toHaveLength(1);
    expect(text.getAttribute("xml:space")).toBeNull();
  });
});

describe("bands grow with the whole size in the SVG (#282)", () => {
  it("a frame's XL title sits on a patch twice as tall, centred on the border", () => {
    const dom = draw([
      {
        op: "add_node",
        node: {
          id: "f",
          label: "VPC",
          shape: "frame",
          x: 0,
          y: 0,
          width: 400,
          height: 300,
          textStyles: { label: { size: "XL" } },
        },
      },
    ]);
    const patch = dom.querySelector(`[data-node="f"] > rect[fill="${SURFACE_LIGHT.canvasBg}"]`);
    expect(Number(patch?.getAttribute("height"))).toBe(frameTitleBand(24));
    expect(Number(patch?.getAttribute("y"))).toBe(-frameTitleBand(24) / 2);
    expect(textOf(dom, "VPC")?.getAttribute("font-size")).toBe("24");
  });

  it("the transparent export cuts the same grown patch out of the border", () => {
    const dom = draw(
      [
        {
          op: "add_node",
          node: {
            id: "f",
            label: "VPC",
            shape: "frame",
            x: 0,
            y: 0,
            width: 400,
            height: 300,
            textStyles: { label: { size: "XL" } },
          },
        },
      ],
      { background: false },
    );
    const heights = [...dom.querySelectorAll('[data-node="f"] mask rect')].map((r) =>
      Number(r.getAttribute("height")),
    );
    expect(heights).toContain(frameTitleBand(24));
  });

  it("a fragment's XL condition is centred in its grown band", () => {
    const dom = draw([
      {
        op: "add_node",
        node: {
          id: "g",
          label: "[ok]",
          shape: "fragment",
          x: 0,
          y: 0,
          width: 300,
          height: 200,
          textStyles: { label: { size: "XL" } },
        },
      },
    ]);
    const line = textOf(dom, "[ok]")?.querySelector("tspan");
    expect(Number(line?.getAttribute("y"))).toBeCloseTo(
      FRAGMENT_GUARD.top + fragmentGuardBand(22) / 2,
    );
  });

  it("an icon's XL name band keeps its top and grows down", () => {
    const dom = draw([
      {
        op: "add_node",
        node: {
          id: "i",
          label: "DB",
          shape: "icon",
          icon: "database",
          x: 0,
          y: 0,
          width: 96,
          height: 96,
          textStyles: { label: { size: "XL" } },
        },
      },
    ]);
    const line = textOf(dom, "DB")?.querySelector("tspan");
    expect(Number(line?.getAttribute("y"))).toBeCloseTo(96 - ICON_LABEL_H + iconLabelBand(24) / 2);
  });
});

describe("class and entity rows in the SVG (#282)", () => {
  it("a class's big row is a run on a taller row, and the card grew to hold it", () => {
    const ops = [
      { op: "add_node", node: { id: "k", label: "Order", shape: "class", x: 0, y: 0 } },
      {
        op: "update_node",
        id: "k",
        set: {
          attributes: ["id", "total"],
          textStyles: { attributes: { spans: [{ from: 3, to: 8, size: "XL", bold: true }] } },
        },
      },
    ];
    const doc = docFrom(ops);
    const node = doc.nodes.find((n) => n.id === "k")!;
    expect(node.height).toBe(classNodeHeight(node.data));
    expect(node.height).toBe(classNodeHeight({ attributes: ["id", "total"] }) + CLASS_ROW_H);
    const dom = parse(renderVectorSvg(doc));
    const row = textOf(dom, "total")!;
    expect(tspanOf(row, "total")?.getAttribute("font-size")).toBe(String(CLASS_MEMBER_FONT * 2));
    expect(tspanOf(row, "total")?.getAttribute("font-weight")).toBe("700");
  });

  it("an entity's styled column name is a run; the card is wider", () => {
    const plain = docFrom([
      {
        op: "add_node",
        node: { id: "e", label: "u", shape: "entity", x: 0, y: 0, columns: ["email text"] },
      },
    ]).nodes[0]!;
    const doc = docFrom([
      {
        op: "add_node",
        node: {
          id: "e",
          label: "u",
          shape: "entity",
          x: 0,
          y: 0,
          columns: ["email text"],
          textStyles: { columns: { spans: [{ from: 0, to: 5, size: "XL" }] } },
        },
      },
    ]);
    const node = doc.nodes[0]!;
    expect(node.width).toBeGreaterThanOrEqual(plain.width!);
    expect(node.height).toBeGreaterThan(plain.height!);
    const dom = parse(renderVectorSvg(doc));
    expect(tspanOf(textOf(dom, "email"), "email")?.getAttribute("font-size")).toBe(
      String(ENTITY_COLUMN_FONT * 2),
    );
  });
});

describe("styled line labels in the SVG (#282)", () => {
  const ops = (textStyles?: unknown) => [
    { op: "add_node", node: { id: "a", label: "A", shape: "rect", x: 0, y: 0 } },
    { op: "add_node", node: { id: "b", label: "B", shape: "rect", x: 400, y: 0 } },
    { op: "add_edge", edge: { id: "e", source: "a", target: "b", label: "calls now", textStyles } },
  ];

  it("a label's patch is measured at its sizes and its runs are tspans", () => {
    const style: TextStyle = { size: "XL", spans: [{ from: 0, to: 5, bold: true }] };
    const dom = draw(ops({ label: style }));
    const patch = dom.querySelector('[data-edge-labels="e"] rect.pill')!;
    const size = pillSize("calls now", style);
    expect(Number(patch.getAttribute("height"))).toBeCloseTo(size.height);
    expect(Number(patch.getAttribute("width"))).toBeCloseTo(size.width);
    expect(size.height).toBeCloseTo(1.5 * 22);
    const text = textOf(dom, "calls now")!;
    expect(text.getAttribute("font-size")).toBe("22");
    expect(tspanOf(text, "calls")?.getAttribute("font-weight")).toBe("700");
    expect(Number(text.getAttribute("dy"))).toBeCloseTo(0.35 * 22);
  });

  it("an unstyled label is drawn as before", () => {
    const text = textOf(draw(ops()), "calls now")!;
    expect(text.getAttribute("font-size")).toBe(String(PILL.fontSize));
    expect(text.getAttribute("dy")).toBe("0.35em");
    expect(text.children).toHaveLength(0);
  });
});

describe("no style is the drawing as it was (#282)", () => {
  const nodeMarkup = (svg: string, id: string) =>
    parse(svg).querySelector(`[data-node="${id}"]`)?.outerHTML;

  it("styling one shape leaves every other shape's markup as it was", () => {
    const base = [
      {
        op: "add_node",
        node: { id: "a", label: "Alpha beta", shape: "rect", x: 0, y: 0, description: "two words" },
      },
      { op: "add_node", node: { id: "b", label: "Gamma", shape: "sticky", x: 300, y: 0 } },
    ];
    const plain = renderVectorSvg(docFrom(base));
    const styled = renderVectorSvg(
      docFrom([
        ...base,
        { op: "update_node", id: "b", set: { textStyles: { label: { bold: true } } } },
      ]),
    );
    expect(nodeMarkup(styled, "a")).toBe(nodeMarkup(plain, "a"));
    expect(nodeMarkup(styled, "b")).not.toBe(nodeMarkup(plain, "b"));
  });

  it("a style that says nothing more than the text's own size draws the plain text", () => {
    const doc = docFrom([
      { op: "add_node", node: { id: "a", label: "Alpha", shape: "rect", x: 0, y: 0 } },
    ]);
    const raw: DiagramDoc = {
      ...doc,
      nodes: doc.nodes.map((n) => ({
        ...n,
        data: { ...n.data, textStyles: { label: { size: "M" } } },
      })),
    };
    expect(nodeMarkup(renderVectorSvg(raw), "a")).toBe(nodeMarkup(renderVectorSvg(doc), "a"));
  });
});
