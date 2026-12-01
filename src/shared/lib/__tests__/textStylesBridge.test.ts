import { readFileSync } from "node:fs";
import { join } from "node:path";

import { parse } from "yaml";
import { beforeEach, describe, expect, it } from "vitest";

import { useDiagramStore } from "../store";
import { textStylesErrors } from "../store/opValidation";
import {
  EDGE_STYLED_PARTS,
  NODE_STYLED_PARTS,
  TEXT_KINDS,
  TEXT_PX_MAX,
  TEXT_PX_MIN,
  TEXT_STEPS,
} from "../textStyle";
import type { AgentOp } from "../types";
import { makeDoc, makeNode } from "./testFixtures";

const store = () => useDiagramStore.getState();
const node = (id: string) => store().nodes.find((n) => n.id === id);
const edge = (id: string) => store().edges.find((e) => e.id === id);
const apply = (...ops: AgentOp[]) => store().applyOps(ops);

describe("textStylesErrors — what an agent sent, part by part (#282)", () => {
  it("names the field it found wrong, with its path", () => {
    expect(textStylesErrors(undefined, NODE_STYLED_PARTS, "node.textStyles")).toEqual([]);
    expect(textStylesErrors([], NODE_STYLED_PARTS, "node.textStyles")).toEqual([
      "node.textStyles must be an object",
    ]);
    expect(
      textStylesErrors(
        { label: { size: 200 }, badge: { bold: true } },
        NODE_STYLED_PARTS,
        "node.textStyles",
      ),
    ).toEqual([
      "node.textStyles.label.size must be S, M, L, XL or a whole number 8–96",
      "node.textStyles.badge is not a styled text (label, description, attributes, methods, columns)",
    ]);
    expect(
      textStylesErrors({ labelEnd: { italic: "yes" } }, EDGE_STYLED_PARTS, "edge.textStyles"),
    ).toEqual(["edge.textStyles.labelEnd.italic must be a boolean"]);
  });
});

describe("text styles over the bridge (#282)", () => {
  beforeEach(() => store().loadDoc(makeDoc([], [], "Bridge"), null));

  it("add_node takes them, made sound", () => {
    const result = apply({
      op: "add_node",
      node: {
        id: "a",
        label: "Hello world",
        description: "Notes",
        x: 0,
        y: 0,
        textStyles: {
          label: { bold: true, spans: [{ from: 6, to: 11, size: "L" }] },
          description: { italic: true },
        },
      },
    });
    expect(result.errors).toEqual([]);
    expect(node("a")?.data.textStyles).toEqual({
      label: { bold: true, spans: [{ from: 6, to: 11, size: "L" }] },
      description: { italic: true },
    });
  });

  it("add_node with a style that is wrong is refused, with where", () => {
    const result = apply({
      op: "add_node",
      node: { id: "a", label: "Hi", x: 0, y: 0, textStyles: { label: { size: 4 } } },
    });
    expect(result.errors).toEqual([
      "add_node: node.textStyles.label.size must be S, M, L, XL or a whole number 8–96",
    ]);
    expect(store().nodes).toEqual([]);
  });

  it("a style for a text the shape does not draw is refused, not dropped", () => {
    const result = apply({
      op: "add_node",
      node: { id: "a", label: "Hi", x: 0, y: 0, textStyles: { attributes: { bold: true } } },
    });
    expect(result.errors).toEqual([
      "add_node: node.textStyles.attributes is not a text a rect draws (label, description)",
    ]);
    expect(store().nodes).toEqual([]);
  });

  it("a span outside its text, or running backwards, is refused", () => {
    const past = apply({
      op: "add_node",
      node: {
        id: "a",
        label: "Hi",
        x: 0,
        y: 0,
        textStyles: { label: { spans: [{ from: 0, to: 3, bold: true }] } },
      },
    });
    expect(past.errors).toEqual([
      "add_node: node.textStyles.label.spans[0] runs past the text (2 characters)",
    ]);
    const backwards = apply({
      op: "add_node",
      node: {
        id: "a",
        label: "Hello",
        x: 0,
        y: 0,
        textStyles: { label: { spans: [{ from: 3, to: 1, bold: true }] } },
      },
    });
    expect(backwards.errors).toEqual([
      "add_node: node.textStyles.label.spans[0].to must be greater than from",
    ]);
    expect(store().nodes).toEqual([]);
  });

  it("update_node: a new label without styles clears the label's; styles sent replace that part only", () => {
    apply({
      op: "add_node",
      node: {
        id: "a",
        label: "Hello",
        description: "Notes",
        x: 0,
        y: 0,
        textStyles: { label: { bold: true }, description: { italic: true } },
      },
    });
    apply({ op: "update_node", id: "a", set: { label: "Bye" } });
    expect(node("a")?.data.textStyles).toEqual({ description: { italic: true } });
    apply({
      op: "update_node",
      id: "a",
      set: { textStyles: { label: { spans: [{ from: 0, to: 3, strike: true }] } } },
    });
    expect(node("a")?.data.textStyles).toEqual({
      label: { strike: true },
      description: { italic: true },
    });
    // an empty style clears that part
    apply({ op: "update_node", id: "a", set: { textStyles: { description: {} } } });
    expect(node("a")?.data.textStyles).toEqual({ label: { strike: true } });
  });

  it("update_node checks its styles against the shape and text it ends with", () => {
    apply({ op: "add_node", node: { id: "a", label: "Hello", x: 0, y: 0 } });
    const wrong = apply({
      op: "update_node",
      id: "a",
      set: { textStyles: { label: { bold: "yes" } } } as never,
    });
    expect(wrong.errors).toEqual(["update_node: set.textStyles.label.bold must be a boolean"]);
    const shape = apply({
      op: "update_node",
      id: "a",
      set: { shape: "class", textStyles: { methods: { bold: true }, description: { bold: true } } },
    });
    expect(shape.errors).toEqual([
      "update_node: set.textStyles.description is not a text a class draws (label, attributes, methods)",
    ]);
    const past = apply({
      op: "update_node",
      id: "a",
      set: { label: "Hi", textStyles: { label: { spans: [{ from: 0, to: 5, bold: true }] } } },
    });
    expect(past.errors).toEqual([
      "update_node: set.textStyles.label.spans[0] runs past the text (2 characters)",
    ]);
    expect(node("a")?.data.label).toBe("Hello");
    expect(node("a")?.data.shape).toBe("rect");
  });

  it("add_edge and update_edge take them, a new label without them clears the label's", () => {
    apply(
      { op: "add_node", node: { id: "a", label: "A", x: 0, y: 0 } },
      { op: "add_node", node: { id: "b", label: "B", x: 300, y: 0 } },
      {
        op: "add_edge",
        edge: {
          id: "e",
          source: "a",
          target: "b",
          label: "calls",
          labelEnd: "0..*",
          textStyles: { label: { italic: true }, labelEnd: { size: "S" } },
        },
      },
    );
    expect(edge("e")?.data?.textStyles).toEqual({
      label: { italic: true },
      labelEnd: { size: "S" },
    });
    apply({ op: "update_edge", id: "e", set: { label: "sends" } });
    expect(edge("e")?.data?.textStyles).toEqual({ labelEnd: { size: "S" } });
    apply({ op: "update_edge", id: "e", set: { textStyles: { labelStart: { bold: true } } } });
    expect(edge("e")?.data?.textStyles).toEqual({
      labelStart: { bold: true },
      labelEnd: { size: "S" },
    });
    const wrong = apply({
      op: "update_edge",
      id: "e",
      set: { textStyles: { middle: { bold: true } } } as never,
    });
    expect(wrong.errors).toEqual([
      "update_edge: set.textStyles.middle is not a styled text (label, labelStart, labelEnd)",
    ]);
    const past = apply({
      op: "add_edge",
      edge: {
        source: "b",
        target: "a",
        label: "ok",
        textStyles: { label: { spans: [{ from: 0, to: 9, bold: true }] } },
      },
    });
    expect(past.errors).toEqual([
      "add_edge: edge.textStyles.label.spans[0] runs past the text (2 characters)",
    ]);
    expect(store().edges).toHaveLength(1);
  });

  it("get_diagram returns them with the document, and the remembered sizes", () => {
    store().loadDoc({ ...makeDoc([], []), textSizes: { name: "L" } }, null);
    apply({
      op: "add_node",
      node: { id: "a", label: "Hi", x: 0, y: 0, textStyles: { label: { bold: true } } },
    });
    const doc = store().toDoc();
    expect(doc.nodes[0]?.data.textStyles).toEqual({ label: { bold: true } });
    expect(doc.textSizes).toEqual({ name: "L" });
  });

  it("set_diagram cleans them like a file open", () => {
    const base = makeNode({ id: "a", label: "Hi" });
    apply({
      op: "set_diagram",
      doc: makeDoc(
        [{ ...base, data: { ...base.data, textStyles: { label: { size: 1, spans: [] } } } }],
        [],
      ),
    });
    expect(node("a")?.data.textStyles).toEqual({ label: { size: 8 } });
  });
});

/** docs/openapi.yaml is the API's source of truth — its text style schemas follow textStyle.ts */
describe("openapi.yaml describes text styles as the store reads them (#282)", () => {
  const spec = parse(readFileSync(join(__dirname, "../../../../docs/openapi.yaml"), "utf8"));
  const schemas = spec.components.schemas;
  const keys = (schema: { properties: object }) => Object.keys(schema.properties).sort();
  const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });

  it("TextSize: a step, or whole px within the range", () => {
    const [step, px] = schemas.TextSize.oneOf;
    expect(step.enum).toEqual([...TEXT_STEPS]);
    expect(px).toMatchObject({ type: "integer", minimum: TEXT_PX_MIN, maximum: TEXT_PX_MAX });
  });

  it("TextStyle and TextSpan carry the marks; a span is from–to", () => {
    expect(keys(schemas.TextStyle)).toEqual(["bold", "italic", "size", "spans", "strike"]);
    expect(schemas.TextStyle.properties.spans.items).toEqual(ref("TextSpan"));
    expect(keys(schemas.TextSpan)).toEqual(["bold", "from", "italic", "size", "strike", "to"]);
    expect(schemas.TextSpan.required).toEqual(["from", "to"]);
  });

  it("the styled texts of a node and a line, and the kinds a diagram remembers", () => {
    expect(keys(schemas.NodeTextStyles)).toEqual([...NODE_STYLED_PARTS].sort());
    expect(keys(schemas.EdgeTextStyles)).toEqual([...EDGE_STYLED_PARTS].sort());
    expect(keys(schemas.TextSizes)).toEqual([...TEXT_KINDS].sort());
    for (const part of NODE_STYLED_PARTS) {
      expect(schemas.NodeTextStyles.properties[part]).toEqual(ref("TextStyle"));
    }
    for (const kind of TEXT_KINDS) {
      expect(schemas.TextSizes.properties[kind]).toEqual(ref("TextSize"));
    }
  });

  it("add_node, update_node, add_edge and update_edge take them; a diagram has its sizes", () => {
    expect(schemas.NodeInput.properties.textStyles.$ref).toBe(ref("NodeTextStyles").$ref);
    expect(schemas.NodePatch.properties.textStyles.$ref).toBe(ref("NodeTextStyles").$ref);
    expect(schemas.EdgeStyle.properties.textStyles.$ref).toBe(ref("EdgeTextStyles").$ref);
    expect(schemas.DiagramDoc.properties.textSizes.$ref).toBe(ref("TextSizes").$ref);
  });

  it("GET /api's op lines (bridge.rs) list them", () => {
    const rust = readFileSync(join(__dirname, "../../../../src-tauri/src/bridge.rs"), "utf8");
    for (const op of ["add_node", "update_node", "add_edge"]) {
      const line = rust.split("\n").find((l) => l.trim().startsWith(`"${op} {`));
      expect(line).toContain("textStyles?");
    }
  });
});
