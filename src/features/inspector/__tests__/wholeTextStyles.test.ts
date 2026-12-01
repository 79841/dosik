import { beforeEach, describe, expect, it } from "vitest";

import { useDiagramStore } from "../../../shared/lib/store";
import type { AgentOp, DiagramEdge, DiagramNode } from "../../../shared/lib/types";
import {
  applyWholeEdit,
  edgeTexts,
  markEdit,
  nodeTexts,
  previewBase,
  previewWholeEdit,
  restorePreview,
  sizeEdit,
  stepEdit,
  textRows,
  wholeState,
} from "../wholeTextStyles";

const load = (ops: AgentOp[]) => {
  useDiagramStore.getState().loadDoc({ version: 1, title: "T", nodes: [], edges: [] }, null);
  useDiagramStore.getState().applyOps(ops);
};
const node = (id: string): DiagramNode =>
  useDiagramStore.getState().nodes.find((n) => n.id === id)!;
const edge = (id: string): DiagramEdge =>
  useDiagramStore.getState().edges.find((e) => e.id === id)!;
const styles = (id: string) => node(id).data.textStyles;
const past = () => useDiagramStore.getState().past.length;

const PNG = "data:image/png;base64,iVBORw0KGgo=";

const BOX: AgentOp = {
  op: "add_node",
  node: { id: "b", label: "Payments", description: "Charges", badge: "beta", x: 0, y: 0 },
};

beforeEach(() => load([]));

describe("the texts the whole-text styles reach (#282)", () => {
  it("a box: its name and description — never its badge", () => {
    load([BOX]);
    expect(nodeTexts(node("b")).map((t) => [t.part, t.text, t.m])).toEqual([
      ["label", "Payments", 12],
      ["description", "Charges", 11],
    ]);
  });

  it("only the texts a shape shows: a box without a description has its name alone", () => {
    load([{ op: "add_node", node: { id: "b", label: "Payments", x: 0, y: 0 } }]);
    expect(nodeTexts(node("b")).map((t) => t.part)).toEqual(["label"]);
  });

  it("a class: name, attributes, methods — not its stereotype; an entity: name, fields", () => {
    load([
      { op: "add_node", node: { id: "c", label: "Order", shape: "class", x: 0, y: 0 } },
      {
        op: "update_node",
        id: "c",
        set: {
          stereotype: "entity",
          attributes: ["+ id: UUID", "- total: Money"],
          methods: ["+ pay(): void"],
        },
      },
      {
        op: "add_node",
        node: { id: "e", label: "orders", shape: "entity", columns: ["id uuid PK"], x: 300, y: 0 },
      },
    ]);
    expect(nodeTexts(node("c")).map((t) => [t.part, t.text])).toEqual([
      ["label", "Order"],
      ["attributes", "+ id: UUID\n- total: Money"],
      ["methods", "+ pay(): void"],
    ]);
    expect(nodeTexts(node("e")).map((t) => t.part)).toEqual(["label", "columns"]);
  });

  it("an image has none; asked for one part, a shape gives that one only", () => {
    load([
      BOX,
      {
        op: "add_node",
        node: { id: "i", label: "alt", shape: "image", src: PNG, x: 300, y: 0 },
      },
    ]);
    expect(nodeTexts(node("i"))).toEqual([]);
    expect(nodeTexts(node("b"), ["description"]).map((t) => t.part)).toEqual(["description"]);
    expect(nodeTexts(node("b"), ["attributes"])).toEqual([]);
  });

  it("a line: the labels it has, each at its own 11", () => {
    load([
      { op: "add_node", node: { id: "a", label: "A", x: 0, y: 0 } },
      { op: "add_node", node: { id: "z", label: "Z", x: 300, y: 0 } },
      {
        op: "add_edge",
        edge: { id: "e", source: "a", target: "z", label: "retry", labelEnd: "N" },
      },
    ]);
    expect(edgeTexts(edge("e")).map((t) => [t.part, t.text, t.m])).toEqual([
      ["label", "retry", 11],
      ["labelEnd", "N", 11],
    ]);
    expect(edgeTexts(edge("e"), ["label"]).map((t) => t.part)).toEqual(["label"]);
  });
});

describe("the Text popover's rows (#282)", () => {
  it("one shape: a row per text, named alone", () => {
    load([BOX]);
    expect(textRows([node("b")], []).map((r) => [r.label, r.count])).toEqual([
      ["Name", undefined],
      ["Description", undefined],
    ]);
  });

  it("several shapes: a row per kind with how many", () => {
    load([
      BOX,
      { op: "add_node", node: { id: "l", label: "Ledger", description: "Keeps", x: 200, y: 0 } },
      { op: "add_node", node: { id: "n", label: "Notify", x: 400, y: 0 } },
    ]);
    expect(textRows([node("b"), node("l"), node("n")], []).map((r) => [r.label, r.count])).toEqual([
      ["Names", 3],
      ["Descriptions", 2],
    ]);
  });

  it("a class's rows come as two kinds, an entity's as Fields; with a line, its labels too", () => {
    load([
      { op: "add_node", node: { id: "c", label: "Order", shape: "class", x: 0, y: 0 } },
      {
        op: "update_node",
        id: "c",
        set: { attributes: ["+ id: UUID"], methods: ["+ pay(): void"] },
      },
      {
        op: "add_node",
        node: { id: "e", label: "orders", shape: "entity", columns: ["id uuid PK"], x: 300, y: 0 },
      },
      { op: "add_edge", edge: { id: "l", source: "c", target: "e", label: "has" } },
    ]);
    expect(textRows([node("c")], []).map((r) => r.label)).toEqual([
      "Name",
      "Attributes",
      "Methods",
    ]);
    expect(textRows([node("e")], []).map((r) => r.label)).toEqual(["Name", "Fields"]);
    expect(textRows([node("c"), node("e")], [edge("l")]).map((r) => [r.label, r.count])).toEqual([
      ["Names", 2],
      ["Attributes", 1],
      ["Methods", 1],
      ["Fields", 1],
      ["Line labels", 1],
    ]);
  });
});

describe("what a row shows", () => {
  it("the step and px every text shares; a style on when every text has it whole", () => {
    load([
      BOX,
      {
        op: "update_node",
        id: "b",
        set: {
          textStyles: {
            label: { size: "L", bold: true },
            description: { spans: [{ from: 0, to: 3, bold: true }] },
          },
        },
      },
    ]);
    const [name, desc] = textRows([node("b")], []);
    expect(wholeState(name!.texts)).toEqual({
      step: "L",
      px: 16,
      bold: true,
      italic: false,
      strike: false,
    });
    // bold on some words is not the whole text's
    expect(wholeState(desc!.texts)).toMatchObject({ step: "M", px: 11, bold: false });
  });

  it("mixed values: no step and no px", () => {
    load([
      { op: "add_node", node: { id: "a", label: "A", x: 0, y: 0 } },
      { op: "add_node", node: { id: "b", label: "B", x: 200, y: 0 } },
      { op: "update_node", id: "b", set: { textStyles: { label: { size: "L" } } } },
    ]);
    expect(wholeState(textRows([node("a"), node("b")], [])[0]!.texts)).toMatchObject({
      step: undefined,
      px: undefined,
    });
  });

  it("a px between the steps lights no step", () => {
    load([BOX, { op: "update_node", id: "b", set: { textStyles: { label: { size: 14 } } } }]);
    expect(wholeState(nodeTexts(node("b"), ["label"]))).toMatchObject({ step: undefined, px: 14 });
  });

  it("the same step at different px (a text shape's 13, a box's 12) lights it, px reads none", () => {
    load([
      { op: "add_node", node: { id: "a", label: "A", x: 0, y: 0 } },
      { op: "add_node", node: { id: "t", label: "T", shape: "text", x: 200, y: 0 } },
    ]);
    expect(wholeState([...nodeTexts(node("a")), ...nodeTexts(node("t"))])).toMatchObject({
      step: "M",
      px: undefined,
    });
  });
});

describe("the edits", () => {
  it("a size goes to each text whole, its words' sizes go, and each kind is remembered", () => {
    load([
      BOX,
      {
        op: "update_node",
        id: "b",
        set: { textStyles: { label: { spans: [{ from: 0, to: 3, size: 20, bold: true }] } } },
      },
    ]);
    const before = past();
    applyWholeEdit(sizeEdit(nodeTexts(node("b")), "XL"));
    expect(styles("b")).toEqual({
      label: { size: "XL", spans: [{ from: 0, to: 3, bold: true }] },
      description: { size: "XL" },
    });
    expect(past()).toBe(before + 1);
    expect(useDiagramStore.getState().textSizes).toEqual({ name: "XL", description: "XL" });
  });

  it("a style toggles: on for all unless every text has it, then off for all", () => {
    load([
      { op: "add_node", node: { id: "a", label: "A", x: 0, y: 0 } },
      { op: "add_node", node: { id: "b", label: "B", x: 200, y: 0 } },
      { op: "update_node", id: "b", set: { textStyles: { label: { bold: true } } } },
    ]);
    const names = () => [...nodeTexts(node("a")), ...nodeTexts(node("b"))];
    applyWholeEdit(markEdit(names(), "bold"));
    expect([styles("a"), styles("b")]).toEqual([
      { label: { bold: true } },
      { label: { bold: true } },
    ]);
    applyWholeEdit(markEdit(names(), "bold"));
    expect([styles("a"), styles("b")]).toEqual([undefined, undefined]);
    // a style is not remembered
    expect(useDiagramStore.getState().textSizes).toEqual({});
  });

  it("a step moves each text one from its own, stops at the ends, a px goes to the nearest step", () => {
    load([
      BOX,
      { op: "add_node", node: { id: "x", label: "X", description: "Big", x: 300, y: 0 } },
      {
        op: "update_node",
        id: "x",
        set: { textStyles: { label: { size: "XL" }, description: { size: 13 } } },
      },
    ]);
    const all = () => [...nodeTexts(node("b")), ...nodeTexts(node("x"))];
    applyWholeEdit(stepEdit(all(), 1));
    expect(styles("b")).toEqual({ label: { size: "L" }, description: { size: "L" } });
    // XL stays; 13 (between M 11 and L 15) goes up to L
    expect(styles("x")).toEqual({ label: { size: "XL" }, description: { size: "L" } });
    applyWholeEdit(stepEdit(all(), -1));
    applyWholeEdit(stepEdit(all(), -1));
    applyWholeEdit(stepEdit(all(), -1));
    expect(styles("b")).toEqual({ label: { size: "S" }, description: { size: "S" } });
  });

  it("a step remembers each kind's new size; at the ends nothing changes and no step is left", () => {
    load([BOX, { op: "update_node", id: "b", set: { textStyles: { label: { size: "XL" } } } }]);
    applyWholeEdit(stepEdit(nodeTexts(node("b"), ["description"]), 1));
    expect(useDiagramStore.getState().textSizes).toEqual({ description: "L" });
    const before = past();
    applyWholeEdit(stepEdit(nodeTexts(node("b"), ["label"]), 1));
    expect(past()).toBe(before);
  });

  it("a line's label takes the edits too", () => {
    load([
      { op: "add_node", node: { id: "a", label: "A", x: 0, y: 0 } },
      { op: "add_node", node: { id: "z", label: "Z", x: 300, y: 0 } },
      { op: "add_edge", edge: { id: "e", source: "a", target: "z", label: "retry" } },
    ]);
    applyWholeEdit(markEdit(edgeTexts(edge("e")), "italic"));
    expect(edge("e").data?.textStyles).toEqual({ label: { italic: true } });
    applyWholeEdit(sizeEdit(edgeTexts(edge("e")), 14));
    expect(useDiagramStore.getState().textSizes).toEqual({ lineLabel: 14 });
  });

  it("a preview shows a size with no undo step; put back, it leaves nothing", () => {
    load([BOX]);
    const texts = nodeTexts(node("b"));
    const base = previewBase(texts);
    const before = past();
    previewWholeEdit(sizeEdit(texts, 20).changes);
    expect(styles("b")).toEqual({ label: { size: 20 }, description: { size: 20 } });
    expect(past()).toBe(before);
    expect(useDiagramStore.getState().textSizes).toEqual({});
    restorePreview(base);
    expect(styles("b")).toBeUndefined();
    expect(past()).toBe(before);
  });

  it("a preview grows a card as the store's edit does; put back, the card is its size again", () => {
    load([
      { op: "add_node", node: { id: "c", label: "Order", shape: "class", x: 0, y: 0 } },
      { op: "update_node", id: "c", set: { attributes: ["+ id: UUID", "- total: Money"] } },
    ]);
    const { width, height } = node("c");
    const texts = nodeTexts(node("c"), ["attributes"]);
    const base = previewBase(texts);
    previewWholeEdit(sizeEdit(texts, 48).changes);
    expect(node("c").height! > height!).toBe(true);
    restorePreview(base);
    expect(node("c")).toMatchObject({ width, height });
    expect(styles("c")).toBeUndefined();
  });

  it("a line's label is put back too", () => {
    load([
      { op: "add_node", node: { id: "a", label: "A", x: 0, y: 0 } },
      { op: "add_node", node: { id: "z", label: "Z", x: 300, y: 0 } },
      {
        op: "add_edge",
        edge: {
          id: "e",
          source: "a",
          target: "z",
          label: "retry",
          textStyles: { label: { bold: true } },
        },
      },
    ]);
    const texts = edgeTexts(edge("e"));
    const base = previewBase(texts);
    previewWholeEdit(sizeEdit(texts, 30).changes);
    expect(edge("e").data?.textStyles).toEqual({ label: { bold: true, size: 30 } });
    restorePreview(base);
    expect(edge("e").data?.textStyles).toEqual({ label: { bold: true } });
  });
});
