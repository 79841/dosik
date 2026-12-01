import { describe, expect, it } from "vitest";

import {
  CLASS_MEMBER_FONT,
  CLASS_NAME_H,
  CLASS_ROW_H,
  CLASS_SECTION_PAD,
  CLASS_STEREOTYPE_H,
  CLASS_TEXT_PAD,
  classDividerYs,
  classLayout,
  classNodeHeight,
  classNodeWidth,
  textWidth,
} from "../classShape";
import {
  ENTITY_COLUMN_FONT,
  ENTITY_HEADER_H,
  ENTITY_ROW_H,
  ENTITY_ROWS_PAD,
  ENTITY_TEXT_PAD,
  entityKeyGutter,
  entityLayout,
  entityNodeHeight,
  entityNodeWidth,
} from "../entityShape";
import { useDiagramStore } from "../store";
import { createShapeNode, normalizeNode } from "../store/nodeFactory";
import { runsText } from "../textLayout";
import type { DiagramNode } from "../types";

/**
 * A class's or an entity's rows take their styles (#282): a row is as tall as
 * its biggest letter, at the card's own row-to-text ratio, and the card grows
 * to hold its rows and its widest row — what the canvas and the SVG both draw.
 */
describe("class cards follow their styled rows (#282)", () => {
  const XL = CLASS_MEMBER_FONT * 2;

  it("with no style, the layout is the card as it always was", () => {
    const data = { label: "K", stereotype: "s", attributes: ["a", "b"], methods: ["m()"] };
    const layout = classLayout(data);
    expect(layout.dividers).toEqual(classDividerYs(data));
    expect(layout.height).toBe(classNodeHeight(data));
    expect(layout.nameTop).toBe(CLASS_STEREOTYPE_H);
    expect(layout.nameH).toBe(CLASS_NAME_H);
    const first = CLASS_STEREOTYPE_H + CLASS_NAME_H + CLASS_SECTION_PAD;
    expect(layout.attributes.map((r) => [r.top, r.height])).toEqual([
      [first, CLASS_ROW_H],
      [first + CLASS_ROW_H, CLASS_ROW_H],
    ]);
  });

  it("a row with an XL word is twice as tall, and the card and the rules below it move down", () => {
    const plain = { label: "K", attributes: ["id", "name"], methods: ["m()"] };
    // the second row's word, at offset 3 in "id\nname"
    const styled = {
      ...plain,
      textStyles: { attributes: { spans: [{ from: 3, to: 7, size: "XL" as const }] } },
    };
    const layout = classLayout(styled);
    expect(layout.attributes.map((r) => r.height)).toEqual([CLASS_ROW_H, CLASS_ROW_H * 2]);
    expect(layout.attributes[1]!.px).toBe(XL);
    expect(runsText(layout.attributes[1]!.runs)).toBe("name");
    expect(classNodeHeight(styled)).toBe(classNodeHeight(plain) + CLASS_ROW_H);
    expect(classDividerYs(styled)[1]).toBe(classDividerYs(plain)[1]! + CLASS_ROW_H);
  });

  it("a small row is shorter — its height follows its letters", () => {
    const layout = classLayout({
      label: "K",
      attributes: ["a"],
      textStyles: { attributes: { size: "S" } },
    });
    expect(layout.attributes[0]!.height).toBeCloseTo(
      (CLASS_ROW_H * (CLASS_MEMBER_FONT - 2)) / CLASS_MEMBER_FONT,
    );
  });

  it("the card is as wide as its widest row at its letters' sizes", () => {
    const data = {
      label: "K",
      methods: ["save(): void"],
      textStyles: { methods: { size: "XL" as const } },
    };
    expect(classNodeWidth(data, 0)).toBe(
      Math.ceil(textWidth("save(): void", XL) + CLASS_TEXT_PAD * 2),
    );
    expect(classNodeWidth({ ...data, textStyles: undefined }, 0)).toBeLessThan(
      classNodeWidth(data, 0),
    );
  });

  it("an XL name widens the card and makes its strip taller", () => {
    const data = {
      label: "Order",
      attributes: ["id"],
      textStyles: { label: { size: "XL" as const } },
    };
    const layout = classLayout(data);
    expect(layout.nameH).toBe(CLASS_NAME_H * 2);
    expect(layout.dividers[0]).toBe(CLASS_NAME_H * 2);
    expect(classNodeWidth(data, 0)).toBe(Math.ceil(textWidth("Order", 24) + CLASS_TEXT_PAD * 2));
  });

  it("a new class with a remembered name size holds its name at that size", () => {
    const made = createShapeNode(
      "class",
      { x: 0, y: 0 },
      { label: "Order", textStyles: { label: { size: "XL" } } },
    );
    expect(made.height).toBe(CLASS_NAME_H * 2);
    // an unstyled class starts at its default size, as it always did
    expect(createShapeNode("class", { x: 0, y: 0 }, { label: "Order" }).height).toBe(CLASS_NAME_H);
  });

  it("a class opened from a file grows to its styled rows", () => {
    const raw = createShapeNode("class", { x: 0, y: 0 }, { label: "K" });
    const file = {
      ...raw,
      height: 10,
      data: {
        ...raw.data,
        attributes: ["id"],
        textStyles: { attributes: { size: "XL" } },
      },
    } as DiagramNode;
    const opened = normalizeNode(file);
    expect(opened.height).toBe(classNodeHeight(opened.data));
    expect(opened.height).toBe(CLASS_NAME_H + CLASS_SECTION_PAD * 2 + CLASS_ROW_H * 2);
  });
});

describe("entity cards follow their styled rows (#282)", () => {
  const XL = ENTITY_COLUMN_FONT * 2;

  it("with no style, the layout is the card as it always was", () => {
    const layout = entityLayout({ label: "orders", columns: ["id uuid PK", "note"] });
    expect(layout.headerH).toBe(ENTITY_HEADER_H);
    expect(layout.height).toBe(entityNodeHeight({ columns: ["id uuid PK", "note"] }));
    expect(layout.rows.map((r) => [r.top, r.height])).toEqual([
      [ENTITY_HEADER_H + ENTITY_ROWS_PAD, ENTITY_ROW_H],
      [ENTITY_HEADER_H + ENTITY_ROWS_PAD + ENTITY_ROW_H, ENTITY_ROW_H],
    ]);
  });

  it("a row's name and type keep their own runs; the row is as tall as its biggest letter", () => {
    // "id uuid PK\nemail text" — "email" XL and bold, "text" italic
    const data = {
      label: "users",
      columns: ["id uuid PK", "email text"],
      textStyles: {
        columns: {
          spans: [
            { from: 11, to: 16, size: "XL" as const, bold: true },
            { from: 17, to: 21, italic: true },
          ],
        },
      },
    };
    const layout = entityLayout(data);
    const row = layout.rows[1]!;
    expect(row.name.map((r) => [r.text, r.px, r.bold])).toEqual([["email", XL, true]]);
    expect(row.type.map((r) => [r.text, r.italic])).toEqual([["text", true]]);
    expect(row.px).toBe(XL);
    expect(row.height).toBe(ENTITY_ROW_H * 2);
    expect(entityNodeHeight(data)).toBe(ENTITY_HEADER_H + ENTITY_ROWS_PAD * 2 + ENTITY_ROW_H * 3);
    const gutter = entityKeyGutter(data.columns);
    expect(entityNodeWidth(data, 0)).toBe(
      Math.ceil(
        Math.max(
          gutter +
            textWidth("email", XL) +
            16 +
            textWidth("text", ENTITY_COLUMN_FONT) +
            ENTITY_TEXT_PAD,
          gutter +
            textWidth("id", ENTITY_COLUMN_FONT) +
            16 +
            textWidth("uuid", ENTITY_COLUMN_FONT) +
            ENTITY_TEXT_PAD,
          textWidth("users", 12) + ENTITY_TEXT_PAD * 2,
        ),
      ),
    );
  });

  it("an XL name makes the header taller and the rows start under it", () => {
    const layout = entityLayout({
      label: "orders",
      columns: ["id"],
      textStyles: { label: { size: "XL" } },
    });
    expect(layout.headerH).toBe(ENTITY_HEADER_H * 2);
    expect(layout.rows[0]!.top).toBe(ENTITY_HEADER_H * 2 + ENTITY_ROWS_PAD);
  });

  it("a new entity and one opened from a file are sized with their styles", () => {
    const made = createShapeNode(
      "entity",
      { x: 0, y: 0 },
      { label: "o", columns: ["id"], textStyles: { columns: { size: "XL" } } },
    );
    expect(made.height).toBe(ENTITY_HEADER_H + ENTITY_ROWS_PAD * 2 + ENTITY_ROW_H * 2);
    const opened = normalizeNode({ ...made, height: 10 });
    expect(opened.height).toBe(made.height);
  });
});

describe("a card grows when its texts are restyled (#282)", () => {
  it("the Text menu's size on a class's rows lifts the card to hold them", () => {
    useDiagramStore.getState().loadDoc({ version: 1, title: "t", nodes: [], edges: [] }, null);
    useDiagramStore.getState().applyOps(
      [
        { op: "add_node", node: { id: "k", label: "Order", shape: "class", x: 0, y: 0 } },
        { op: "update_node", id: "k", set: { attributes: ["id", "total"] } },
        {
          op: "add_node",
          node: { id: "e", label: "u", shape: "entity", x: 300, y: 0, columns: ["id"] },
        },
      ] as never,
      true,
    );
    const nodeOf = (id: string) => useDiagramStore.getState().nodes.find((n) => n.id === id)!;
    const k0 = nodeOf("k");
    const e0 = nodeOf("e");
    useDiagramStore.getState().applyTextStyles([
      { owner: "node", id: "k", part: "attributes", style: { size: "XL" } },
      { owner: "node", id: "e", part: "label", style: { size: "XL" } },
    ]);
    const k = nodeOf("k");
    const e = nodeOf("e");
    expect(k.height).toBe(classNodeHeight(k.data));
    expect(k.height).toBe(k0.height! + CLASS_ROW_H * 2);
    expect(k.width).toBeGreaterThanOrEqual(classNodeWidth(k.data, 0));
    expect(e.height).toBe(e0.height! + ENTITY_HEADER_H);
    // one step undoes the style and the size together
    useDiagramStore.getState().undo();
    expect(nodeOf("k").height).toBe(k0.height);
    expect(nodeOf("k").data.textStyles).toBeUndefined();
  });
});
