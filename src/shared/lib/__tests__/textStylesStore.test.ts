import { beforeEach, describe, expect, it } from "vitest";

import { useDiagramStore } from "../store";
import { documentMayHaveChanged } from "../store/document";
import { normalizeNode } from "../store/nodeFactory";
import { normalizeEdge } from "../store/edgeFactory";
import { DOC_KEYS } from "../store/tabs";
import { rememberedTextSize } from "../store/textStyles";
import type { DiagramEdge, DiagramNode } from "../types";
import { makeDoc, makeEdge, makeNode } from "./testFixtures";

const store = () => useDiagramStore.getState();
const node = (id: string) => store().nodes.find((n) => n.id === id)!;
const edge = (id: string) => store().edges.find((e) => e.id === id)!;

const styled = (
  id: string,
  data: Partial<DiagramNode["data"]>,
  extra: Partial<DiagramNode> = {},
): DiagramNode => {
  const base = makeNode({ id, shape: "rect" });
  return { ...base, ...extra, data: { ...base.data, ...data } };
};

const load = (nodes: DiagramNode[], edges: DiagramEdge[] = [], textSizes?: object) =>
  store().loadDoc({ ...makeDoc(nodes, edges), ...(textSizes ? { textSizes } : {}) } as never, null);

describe("text styles on the way in — file open, paste, duplicate (#282)", () => {
  it("a shape keeps its styles, each made sound for its own text", () => {
    const n = normalizeNode(
      styled("a", {
        label: "Hello world",
        description: "Small print",
        textStyles: {
          // spans overlapping and past the end are laid flat and cut
          label: { bold: true, spans: [{ from: 6, to: 99, italic: true, size: "L" }] },
          description: { size: "S", spans: [{ from: 0, to: 5, strike: true }] },
        },
      }),
    );
    expect(n.data.textStyles).toEqual({
      label: { bold: true, spans: [{ from: 6, to: 11, italic: true, size: "L" }] },
      description: { size: "S", spans: [{ from: 0, to: 5, strike: true }] },
    });
  });

  it("a row field is its rows joined with a line break", () => {
    const n = normalizeNode(
      styled("c", {
        shape: "class",
        label: "Order",
        attributes: ["+ id: int", "+ total: int"],
        methods: ["+ pay()"],
        textStyles: {
          attributes: { spans: [{ from: 10, to: 22, bold: true }] },
          methods: { italic: true },
        },
      }),
    );
    expect(n.data.textStyles).toEqual({
      attributes: { spans: [{ from: 10, to: 22, bold: true }] },
      methods: { italic: true },
    });
    const e = normalizeNode(
      styled("e", {
        shape: "entity",
        label: "users",
        columns: ["id uuid PK", "name text"],
        textStyles: { columns: { spans: [{ from: 11, to: 15, bold: true }] } },
      }),
    );
    expect(e.data.textStyles).toEqual({ columns: { spans: [{ from: 11, to: 15, bold: true }] } });
  });

  it("drops the parts a shape does not draw, and the field when nothing is left", () => {
    const box = normalizeNode(
      styled("a", {
        textStyles: {
          label: { size: "M" },
          attributes: { bold: true },
          columns: { bold: true },
          // not a part at all
          stereotype: { bold: true },
        } as never,
      }),
    );
    expect(box.data).not.toHaveProperty("textStyles");
    // a frame's title is its label; it has no description
    const frame = normalizeNode(
      styled("f", {
        shape: "frame",
        description: "x",
        textStyles: { label: { bold: true }, description: { bold: true } },
      }),
    );
    expect(frame.data.textStyles).toEqual({ label: { bold: true } });
    // an image's label is its alt text, an anchor draws none
    for (const shape of ["image", "anchor"] as const) {
      const n = normalizeNode(styled("i", { shape, textStyles: { label: { bold: true } } }));
      expect(n.data).not.toHaveProperty("textStyles");
    }
    expect(normalizeNode(styled("g", { textStyles: "bold" as never })).data).not.toHaveProperty(
      "textStyles",
    );
  });

  it("an empty text keeps only the whole marks — a remembered size waits for the label", () => {
    const n = normalizeNode(
      styled("a", {
        label: "",
        textStyles: { label: { size: "L", spans: [{ from: 0, to: 3, bold: true }] } },
      }),
    );
    expect(n.data.textStyles).toEqual({ label: { size: "L" } });
  });

  it("a line keeps the styles of its three labels, made sound", () => {
    const raw = makeEdge({ id: "e", source: "a", target: "b", label: "calls" });
    const e = normalizeEdge(
      {
        ...raw,
        data: {
          ...raw.data!,
          labelEnd: "0..*",
          textStyles: {
            label: { spans: [{ from: 0, to: 50, bold: true }] },
            labelStart: { size: 20 },
            labelEnd: { italic: true },
            middle: { bold: true },
          } as never,
        },
      },
      [],
    );
    expect(e.data?.textStyles).toEqual({
      label: { bold: true },
      labelStart: { size: 20 },
      labelEnd: { italic: true },
    });
    const plain = normalizeEdge({ ...raw, data: { ...raw.data!, textStyles: {} } }, []);
    expect(plain.data).not.toHaveProperty("textStyles");
  });

  it("a file opens with its styles cleaned", () => {
    load([styled("a", { label: "Hi", textStyles: { label: { size: 300, strike: true } } })]);
    expect(node("a").data.textStyles).toEqual({ label: { size: 96, strike: true } });
  });

  it("paste and duplicate carry the styles of shapes and lines", () => {
    load(
      [
        styled("a", { label: "Alpha", textStyles: { label: { bold: true } } }, { selected: true }),
        styled("b", { label: "Beta" }, { selected: true, position: { x: 300, y: 0 } }),
      ],
      [
        {
          ...makeEdge({ id: "e", source: "a", target: "b", label: "go" }),
          data: {
            variant: "solid",
            arrow: true,
            label: "go",
            textStyles: { label: { italic: true } },
          },
        },
      ],
    );
    expect(store().copySelection()).toBe(true);
    expect(store().paste()).toBe(true);
    const pasted = store().nodes.filter((n) => n.selected);
    expect(pasted.find((n) => n.data.label === "Alpha")?.data.textStyles).toEqual({
      label: { bold: true },
    });
    expect(store().edges.find((e) => e.selected)?.data?.textStyles).toEqual({
      label: { italic: true },
    });
    expect(store().duplicateSelection()).toBe(true);
    const copies = store().nodes.filter((n) => n.selected);
    expect(copies.find((n) => n.data.label === "Alpha")?.data.textStyles).toEqual({
      label: { bold: true },
    });
    expect(store().edges.filter((e) => e.data?.textStyles?.label?.italic)).toHaveLength(3);
  });
});

describe("a text replaced without its styles loses them (#282)", () => {
  beforeEach(() =>
    load([
      styled("a", {
        label: "Hello",
        description: "Notes",
        textStyles: { label: { bold: true }, description: { italic: true } },
      }),
      styled("c", {
        shape: "class",
        label: "Order",
        attributes: ["+ id: int"],
        methods: ["+ pay()"],
        textStyles: { attributes: { bold: true }, methods: { bold: true } },
      }),
    ]),
  );

  it("a new label with no styles drops the label's, keeps the description's", () => {
    store().updateNodeData("a", { label: "Bye" });
    expect(node("a").data.textStyles).toEqual({ description: { italic: true } });
  });

  it("an edit that leaves the text alone keeps its styles", () => {
    store().updateNodeData("a", { color: "rose", label: "Hello" });
    expect(node("a").data.textStyles).toEqual({
      label: { bold: true },
      description: { italic: true },
    });
  });

  it("a new text sent with its styles takes them, made sound for it", () => {
    store().updateNodeData("a", {
      label: "Hi",
      textStyles: { label: { spans: [{ from: 0, to: 9, size: "XL" }] } },
    });
    // the part sent is replaced; the part left out keeps its own
    expect(node("a").data.textStyles).toEqual({
      label: { size: "XL" },
      description: { italic: true },
    });
    store().updateNodeData("a", { textStyles: { label: undefined } });
    expect(node("a").data.textStyles).toEqual({ description: { italic: true } });
  });

  it("a row edit drops that field's styles only", () => {
    store().updateNodeData("c", { attributes: ["+ id: int", "+ total: int"] });
    expect(node("c").data.textStyles).toEqual({ methods: { bold: true } });
  });

  it("a shape that no longer draws a text drops its styles", () => {
    store().updateNodeData("a", { shape: "text" });
    // a text shape has no description: it went, and its style with it
    expect(node("a").data).not.toHaveProperty("description");
    expect(node("a").data.textStyles).toEqual({ label: { bold: true } });
    store().updateNodeData("c", { shape: "rect" });
    expect(node("c").data).not.toHaveProperty("textStyles");
  });
});

describe("a line's labels follow the same rule (#282)", () => {
  beforeEach(() =>
    load(
      [makeNode({ id: "a" }), makeNode({ id: "b", x: 300 })],
      [
        {
          ...makeEdge({ id: "e", source: "a", target: "b", label: "go" }),
          data: {
            variant: "solid",
            arrow: true,
            label: "go",
            labelStart: "1",
            labelEnd: "n",
            textStyles: {
              label: { bold: true },
              labelStart: { size: "L" },
              labelEnd: { italic: true },
            },
          },
        },
      ],
    ),
  );

  it("a new label with no styles drops the label's", () => {
    store().updateEdgeData("e", { label: "went" });
    expect(edge("e").data?.textStyles).toEqual({
      labelStart: { size: "L" },
      labelEnd: { italic: true },
    });
    store().updateEdgeDataLive("e", { labelStart: "0" });
    expect(edge("e").data?.textStyles).toEqual({ labelEnd: { italic: true } });
  });

  it("styles sent with the text are made sound for it", () => {
    store().updateEdgeData("e", {
      label: "ok",
      textStyles: { label: { spans: [{ from: 1, to: 40, strike: true }] } },
    });
    expect(edge("e").data?.textStyles?.label).toEqual({
      spans: [{ from: 1, to: 2, strike: true }],
    });
  });

  it("never reach the app-wide last line style — a new line is not bold because one was", () => {
    useDiagramStore.setState({ lastEdgeStyle: {} });
    store().updateEdgeData("e", {
      textStyles: { label: { bold: true, size: "XL" } },
      variant: "dashed",
    });
    expect(store().lastEdgeStyle).toEqual({ variant: "dashed" });
    store().onConnect({ source: "b", target: "a", sourceHandle: null, targetHandle: null });
    expect(store().edges.at(-1)?.data).not.toHaveProperty("textStyles");
  });

  it("reversing a line swaps its end labels' styles with the labels", () => {
    store().reverseEdge("e");
    expect(edge("e").data?.labelStart).toBe("n");
    expect(edge("e").data?.textStyles).toEqual({
      label: { bold: true },
      labelStart: { italic: true },
      labelEnd: { size: "L" },
    });
  });
});

describe("applyTextStyles — styles and the remembered size in one undo step (#282)", () => {
  beforeEach(() =>
    load(
      [
        styled("a", { label: "Alpha" }),
        styled("b", { label: "Beta", textStyles: { label: { italic: true } } }),
        styled("i", { shape: "image", label: "alt" }),
      ],
      [makeEdge({ id: "e", source: "a", target: "b", label: "go" })],
    ),
  );

  it("sets every part given, made sound, as one undo step", () => {
    store().applyTextStyles(
      [
        {
          owner: "node",
          id: "a",
          part: "label",
          style: { size: "L", spans: [{ from: 0, to: 99, bold: true }] },
        },
        { owner: "node", id: "b", part: "label", style: { size: "L" } },
        { owner: "edge", id: "e", part: "label", style: { size: "L" } },
      ],
      { name: "L", lineLabel: "L" },
    );
    expect(store().past).toHaveLength(1);
    expect(node("a").data.textStyles).toEqual({ label: { bold: true, size: "L" } });
    expect(node("b").data.textStyles).toEqual({ label: { size: "L" } });
    expect(edge("e").data?.textStyles).toEqual({ label: { size: "L" } });
    expect(store().textSizes).toEqual({ name: "L", lineLabel: "L" });
    store().undo();
    expect(node("a").data).not.toHaveProperty("textStyles");
    expect(node("b").data.textStyles).toEqual({ label: { italic: true } });
    expect(edge("e").data).not.toHaveProperty("textStyles");
    expect(store().textSizes).toEqual({});
    store().redo();
    expect(store().textSizes).toEqual({ name: "L", lineLabel: "L" });
  });

  it("undefined clears a part; a part the shape does not draw is left alone", () => {
    store().applyTextStyles([
      { owner: "node", id: "b", part: "label", style: undefined },
      { owner: "node", id: "i", part: "label", style: { bold: true } },
      { owner: "node", id: "a", part: "attributes", style: { bold: true } },
    ]);
    expect(node("b").data).not.toHaveProperty("textStyles");
    expect(node("i").data).not.toHaveProperty("textStyles");
    expect(node("a").data).not.toHaveProperty("textStyles");
  });

  it("a call that changes nothing leaves no undo step", () => {
    const before = store().nodes;
    store().applyTextStyles([
      { owner: "node", id: "b", part: "label", style: { italic: true } },
      { owner: "node", id: "a", part: "label", style: { size: "M" } },
      { owner: "node", id: "nope", part: "label", style: { bold: true } },
    ]);
    expect(store().past).toHaveLength(0);
    expect(store().nodes).toBe(before);
  });

  it("only the remembered size changing updates it without an undo step", () => {
    store().applyTextStyles([{ owner: "node", id: "b", part: "label", style: { italic: true } }], {
      name: 20,
    });
    expect(store().past).toHaveLength(0);
    expect(store().textSizes).toEqual({ name: 20 });
    expect(rememberedTextSize(store(), "name")).toBe(20);
    expect(rememberedTextSize(store(), "row")).toBeUndefined();
    // M is a text's own size: remembering it forgets the kind
    const sizes = store().textSizes;
    store().applyTextStyles([], { name: "M" });
    expect(store().textSizes).toEqual({});
    store().applyTextStyles([], { row: "M" });
    expect(store().textSizes).toEqual({});
    expect(sizes).toEqual({ name: 20 });
  });
});

describe("the remembered sizes are the document's (#282)", () => {
  it("open reads them, made sound; save writes them only when there are some", () => {
    load([makeNode({ id: "a" })], [], { name: 200, row: "XL", lineLabel: "huge", other: "L" });
    expect(store().textSizes).toEqual({ name: 96, row: "XL" });
    expect(store().toDoc().textSizes).toEqual({ name: 96, row: "XL" });
    load([makeNode({ id: "a" })]);
    expect(store().textSizes).toEqual({});
    expect(store().toDoc()).not.toHaveProperty("textSizes");
    store().openProject("p", { ...makeDoc([], []), textSizes: { description: "S" } });
    expect(store().textSizes).toEqual({ description: "S" });
  });

  it("an undo step carries them, and a tab carries them", () => {
    load([makeNode({ id: "a" })]);
    store().commit();
    expect(Object.keys(store().past[0]!).sort()).toEqual(["edges", "nodes", "textSizes", "title"]);
    expect(DOC_KEYS).toContain("textSizes");
  });

  it("a change to them may have changed the document", () => {
    const a = store();
    expect(documentMayHaveChanged(a, { ...a, textSizes: { name: "L" } })).toBe(true);
    expect(documentMayHaveChanged(a, { ...a })).toBe(false);
  });

  it("set_diagram leaves them as they were — an agent's document does not set them", () => {
    load([makeNode({ id: "a" })], [], { name: "L" });
    store().applyOps([
      {
        op: "set_diagram",
        doc: { ...makeDoc([makeNode({ id: "z" })], []), textSizes: { row: "S" } },
      },
    ]);
    expect(store().textSizes).toEqual({ name: "L" });
  });
});

describe("new shapes and lines take the remembered sizes — the user's alone (#282 E6)", () => {
  const sizes = { name: "L", row: 14, lineLabel: "XL", description: "S" } as const;
  beforeEach(() =>
    load(
      [
        makeNode({ id: "a", shape: "rect" }),
        makeNode({ id: "b", shape: "rect", x: 400 }),
        makeNode({ id: "l1", shape: "lifeline", height: 400, y: 1000 }),
        makeNode({ id: "l2", shape: "lifeline", height: 400, x: 300, y: 1000 }),
      ],
      [],
      sizes,
    ),
  );
  const lineSizes = {
    label: { size: "XL" },
    labelStart: { size: "XL" },
    labelEnd: { size: "XL" },
  };

  it("a shape from the rail, a drop or the canvas menu (addNode)", () => {
    expect(node(store().addNode("rect", { x: 0, y: 300 })).data.textStyles).toEqual({
      label: { size: "L" },
    });
    expect(node(store().addNode("text", { x: 0, y: 300 })).data.textStyles).toEqual({
      label: { size: "L" },
    });
    expect(node(store().addNode("class", { x: 0, y: 300 })).data.textStyles).toEqual({
      label: { size: "L" },
      attributes: { size: 14 },
      methods: { size: 14 },
    });
    expect(node(store().addNode("entity", { x: 0, y: 300 })).data.textStyles).toEqual({
      label: { size: "L" },
      columns: { size: 14 },
    });
  });

  it("nothing remembered, nothing taken", () => {
    load([makeNode({ id: "a" }), makeNode({ id: "b", x: 400 })]);
    expect(node(store().addNode("rect", { x: 0, y: 300 })).data).not.toHaveProperty("textStyles");
    store().onConnect({ source: "a", target: "b", sourceHandle: null, targetHandle: null });
    expect(store().edges.at(-1)?.data).not.toHaveProperty("textStyles");
  });

  it("a line dragged from a handle, and a sequence message", () => {
    store().onConnect({ source: "a", target: "b", sourceHandle: null, targetHandle: null });
    expect(store().edges.at(-1)?.data?.textStyles).toEqual(lineSizes);
    store().onConnect({ source: "l1", target: "l2", sourceHandle: null, targetHandle: null });
    expect(store().edges.at(-1)?.data?.textStyles).toEqual(lineSizes);
  });

  it("the Arrow tool — to a shape, to empty canvas, free", () => {
    // shape to empty canvas: a line to a new anchor
    store().drawArrow({ x: 160, y: 28 }, { x: 260, y: 200 });
    expect(store().edges.at(-1)?.data?.textStyles).toEqual(lineSizes);
    // empty canvas to empty canvas: a free arrow
    store().drawArrow({ x: 0, y: 700 }, { x: 200, y: 700 });
    expect(store().edges.at(-1)?.data?.textStyles).toEqual(lineSizes);
    // shape to shape: through onConnect
    store().drawArrow({ x: 160, y: 28 }, { x: 400, y: 28 });
    expect(store().edges.at(-1)?.data?.textStyles).toEqual(lineSizes);
    expect(store().edges).toHaveLength(3);
  });

  it("Connect to… a new shape or a bare arrow", () => {
    store().connectToNew("a", "right", { x: 300, y: 300 }, "rounded");
    expect(store().nodes.at(-1)?.data.textStyles).toEqual({ label: { size: "L" } });
    expect(store().edges.at(-1)?.data?.textStyles).toEqual(lineSizes);
    store().connectToNew("a", "bottom", { x: 0, y: 500 }, "arrow-only");
    expect(store().edges.at(-1)?.data?.textStyles).toEqual(lineSizes);
  });

  it("not an agent's, a paste's or a file's", () => {
    store().applyOps([
      { op: "add_node", node: { id: "n", label: "N", x: 0, y: 600 } },
      { op: "add_edge", edge: { id: "ne", source: "a", target: "n" } },
    ]);
    expect(node("n").data).not.toHaveProperty("textStyles");
    expect(edge("ne").data).not.toHaveProperty("textStyles");
    useDiagramStore.setState((s) => ({
      nodes: s.nodes.map((n) => (n.id === "b" ? { ...n, selected: true } : n)),
    }));
    store().copySelection();
    store().paste();
    expect(store().nodes.at(-1)?.data).not.toHaveProperty("textStyles");
    store().duplicateSelection();
    expect(store().nodes.at(-1)?.data).not.toHaveProperty("textStyles");
    expect(node("a").data).not.toHaveProperty("textStyles");
  });
});
