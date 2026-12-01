import { ReactFlowProvider } from "@xyflow/react";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  CLASS_MEMBER_FONT,
  CLASS_NAME_H,
  CLASS_ROW_H,
  CLASS_SECTION_PAD,
  classLayout,
  classNodeHeight,
} from "../../../shared/lib/classShape";
import { ENTITY_HEADER_H, ENTITY_ROW_H, entityLayout } from "../../../shared/lib/entityShape";
import { pillSize } from "../../../shared/lib/labelPill";
import { fragmentGuardBand, frameTitleBand, iconLabelBand } from "../../../shared/lib/nodeLayout";
import { FRAGMENT_GUARD, ICON_LABEL_H } from "../../../shared/lib/palette";
import type { NodeTextStyles } from "../../../shared/lib/textStyle";
import type { DiagramNode } from "../../../shared/lib/types";
import { ClassSvg } from "../ClassSvg";
import { EntitySvg } from "../EntitySvg";
import { LabelPill } from "../LabelPill";
import { cardRowBands } from "../nodeTextParts";
import { ShapeNode } from "../ShapeNode";

const renderNode = (data: Partial<DiagramNode["data"]>, width = 160, height = 84) =>
  render(
    <ReactFlowProvider>
      {/* @ts-expect-error passes only what ShapeNode reads, not all of NodeProps */}
      <ShapeNode
        id="n1"
        selected={false}
        width={width}
        height={height}
        data={{ label: "Charges cards", shape: "rect", color: "mono", ...data }}
      />
    </ReactFlowProvider>,
  ).container;

/** the inline style as written */
const styleOf = (el: Element | null | undefined) => el?.getAttribute("style") ?? "";
/** the element whose whole text is `text`, deepest first */
const holding = (c: Element, text: string, tag = "span") =>
  [...c.querySelectorAll(tag)].reverse().find((s) => s.textContent === text);

/** a drawn text's own box — the span set at its size, its runs inside it */
const textBox = (c: Element, text: string) =>
  [...c.querySelectorAll("span.leading-snug")].find((s) => s.textContent === text);

// "Charges cards": "cards" bold and XL
const bigWord = { spans: [{ from: 8, to: 13, bold: true, size: "XL" as const }] };

describe("a styled name and description on the canvas (#282)", () => {
  it("a bold XL word in a name is its own run — bold, at its size", () => {
    const c = renderNode({ textStyles: { label: bigWord } });
    const word = holding(c, "cards");
    expect(word).toHaveStyle({ fontSize: "24px", fontWeight: "700" });
    // the rest of the name is the name's own type, unmarked
    expect(styleOf(holding(c, "Charges "))).toBe("");
    // the box the runs sit in is the name's span, at the name's size
    const name = holding(c, "Charges cards");
    expect(name?.className).toContain("text-[12px]");
    expect(styleOf(name)).not.toContain("font-size");
  });

  it("a description's runs, at the description's own size (11)", () => {
    const c = renderNode({
      label: "Pay",
      description: "Charges cards",
      textStyles: { description: bigWord },
    });
    expect(holding(c, "cards")).toHaveStyle({ fontSize: "22px", fontWeight: "700" });
    expect(holding(c, "Charges cards")?.getAttribute("data-text-part")).toBe("description");
  });

  it("a whole size sets the name's box — its lines and empty lines follow it", () => {
    const c = renderNode({ label: "Orders", textStyles: { label: { size: "XL" } } });
    expect(styleOf(textBox(c, "Orders"))).toContain("font-size: 24px");
    // its runs are at the box's size already: no size of their own
    expect([...c.querySelectorAll("span span")].map(styleOf)).toEqual([""]);
  });

  it("a placeholder takes the name's whole size", () => {
    const c = renderNode(
      { shape: "text", label: "", textStyles: { label: { size: "L" } } },
      160,
      40,
    );
    expect(styleOf(holding(c, "Text"))).toContain("font-size: 17px");
  });

  it("with no style the name is the bare string, as before", () => {
    const c = renderNode({ label: "Orders" });
    const name = holding(c, "Orders");
    expect(name?.innerHTML).toBe("Orders");
    expect(styleOf(name)).not.toContain("font-size");
  });

  it("an icon box's name beside its icon takes its runs too", () => {
    const c = renderNode({ icon: "server", textStyles: { label: bigWord } }, 200, 50);
    expect(holding(c, "cards")).toHaveStyle({ fontWeight: "700" });
  });
});

describe("bands grow with the whole text's size on the canvas (#282)", () => {
  const bandOf = (c: Element, text: string) => textBox(c, text)?.parentElement;

  it("a frame's XL title: its patch band twice as tall, still centred on the border", () => {
    const c = renderNode(
      { shape: "frame", label: "VPC", textStyles: { label: { size: "XL" } } },
      400,
      300,
    );
    const band = styleOf(bandOf(c, "VPC"));
    expect(band).toContain(`top: ${-frameTitleBand(24) / 2}px`);
    expect(band).toContain(`height: ${frameTitleBand(24)}px`);
  });

  it("a fragment's XL condition: its band keeps its top and grows", () => {
    const c = renderNode(
      { shape: "fragment", label: "[ok]", textStyles: { label: { size: "XL" } } },
      300,
      200,
    );
    const band = styleOf(bandOf(c, "[ok]"));
    expect(band).toContain(`top: ${FRAGMENT_GUARD.top}px`);
    expect(band).toContain(`height: ${fragmentGuardBand(22)}px`);
  });

  it("an icon's XL name: its band keeps its top and grows down past the node", () => {
    const c = renderNode(
      { shape: "icon", icon: "server", label: "DB", textStyles: { label: { size: "XL" } } },
      96,
      96,
    );
    const band = styleOf(bandOf(c, "DB"));
    expect(band).toContain(`bottom: ${ICON_LABEL_H - iconLabelBand(24)}px`);
    expect(band).toContain(`height: ${iconLabelBand(24)}px`);
  });

  it("at the text's own size the bands are as they were", () => {
    expect(styleOf(bandOf(renderNode({ shape: "icon", label: "DB" }, 96, 96), "DB"))).toContain(
      `bottom: 0px; height: ${ICON_LABEL_H}px`,
    );
  });
});

const palette = {
  fill: "#EEE",
  body: "#FFF",
  border: "#DDD",
  text: "#111",
  ink: "#222",
  muted: "#666",
};

describe("class and entity rows as runs (#282)", () => {
  const classData = {
    label: "Order",
    attributes: ["id: int", "+ total: Money"],
    methods: ["pay()"],
    // "total" in the second row bold and XL; the row starts at 8 in the joined rows
    textStyles: {
      attributes: { spans: [{ from: 10, to: 15, bold: true, size: "XL" as const }] },
    } satisfies NodeTextStyles,
  };
  const drawClass = (data: typeof classData | Omit<typeof classData, "textStyles">) => {
    const layout = classLayout(data);
    return render(
      <svg aria-label="canvas">
        <ClassSvg width={240} height={layout.height} {...palette} name={data.label} {...data} />
      </svg>,
    ).container;
  };

  it("a member row's bold XL word is a tspan; the mark keeps its quiet tone", () => {
    const c = drawClass(classData);
    const row = [...c.querySelectorAll("text")].find((t) => t.textContent === "+ total: Money")!;
    const word = [...row.querySelectorAll("tspan")].find((t) => t.textContent === "total")!;
    expect(word.getAttribute("font-size")).toBe(String(CLASS_MEMBER_FONT * 2));
    expect(word.getAttribute("font-weight")).toBe("700");
    const mark = [...row.querySelectorAll("tspan")].find((t) => t.textContent === "+")!;
    expect(mark.closest("[fill]")?.getAttribute("fill")).toBe(palette.muted);
    expect(row.getAttribute("xml:space")).toBe("preserve");
  });

  it("the big row is twice as tall: it is centred lower, and the methods move down", () => {
    const c = drawClass(classData);
    const y = (text: string) =>
      Number(
        [...c.querySelectorAll("text")].find((t) => t.textContent === text)?.getAttribute("y"),
      );
    const first = CLASS_NAME_H + CLASS_SECTION_PAD;
    expect(y("id: int")).toBe(first + CLASS_ROW_H / 2);
    expect(y("+ total: Money")).toBe(first + CLASS_ROW_H + CLASS_ROW_H);
    expect(y("pay()")).toBe(first + CLASS_ROW_H * 3 + CLASS_SECTION_PAD * 2 + CLASS_ROW_H / 2);
    expect(classNodeHeight(classData)).toBe(
      classNodeHeight({ ...classData, textStyles: undefined }) + CLASS_ROW_H,
    );
  });

  it("an unstyled class draws exactly as it did", () => {
    const { textStyles: _s, ...plain } = classData;
    const c = drawClass(plain);
    const row = [...c.querySelectorAll("text")].find((t) => t.textContent === "id: int")!;
    expect(row.innerHTML).toBe("id: int");
  });

  it("an XL class name: runs on a taller strip", () => {
    const data = { label: "Order", attributes: ["id"], textStyles: { label: bigWord } };
    const layout = classLayout({ ...data, label: "Charges cards" });
    const c = render(
      <svg aria-label="canvas">
        <ClassSvg
          width={240}
          height={layout.height}
          {...palette}
          name="Charges cards"
          attributes={data.attributes}
          textStyles={data.textStyles}
        />
      </svg>,
    ).container;
    const name = [...c.querySelectorAll("text")].find((t) => t.textContent === "Charges cards")!;
    expect(Number(name.getAttribute("y"))).toBe(CLASS_NAME_H);
    expect([...name.querySelectorAll("tspan")].map((t) => t.getAttribute("font-size"))).toEqual([
      null,
      "24",
    ]);
  });

  it("an entity row's name and type keep their runs; the row grows", () => {
    const columns = ["id uuid PK", "email text"];
    const textStyles = {
      columns: { spans: [{ from: 11, to: 16, size: "XL" as const, bold: true }] },
    };
    const layout = entityLayout({ label: "users", columns, textStyles });
    const c = render(
      <svg aria-label="canvas">
        <EntitySvg
          width={240}
          height={layout.height}
          {...palette}
          name="users"
          columns={columns}
          textStyles={textStyles}
        />
      </svg>,
    ).container;
    const name = [...c.querySelectorAll("text")].find((t) => t.textContent === "email")!;
    expect(name.querySelector("tspan")?.getAttribute("font-size")).toBe("23");
    expect(name.querySelector("tspan")?.getAttribute("font-weight")).toBe("700");
    expect(Number(name.getAttribute("y"))).toBe(layout.rows[1]!.top + ENTITY_ROW_H);
    const type = [...c.querySelectorAll("text")].find((t) => t.textContent === "text")!;
    expect(Number(type.getAttribute("y"))).toBe(layout.rows[1]!.top + ENTITY_ROW_H);
  });

  it("double-click strips follow the styled rows", () => {
    const bands = cardRowBands({ shape: "class", color: "mono", ...classData });
    const layout = classLayout(classData);
    expect(bands.map((b) => [b.part, b.row.top, b.row.height])).toEqual([
      ["attributes", layout.attributes[0]!.top, CLASS_ROW_H],
      ["attributes", layout.attributes[1]!.top, CLASS_ROW_H * 2],
      ["methods", layout.methods[0]!.top, CLASS_ROW_H],
    ]);
    const entity = cardRowBands({
      shape: "entity",
      color: "mono",
      label: "u",
      columns: ["id"],
      textStyles: { label: { size: "XL" } },
    });
    expect(entity[0]?.top).toBe(ENTITY_HEADER_H * 2);
  });

  it("a class card on the canvas draws its styled rows", () => {
    const c = renderNode({ shape: "class", ...classData }, 240, classNodeHeight(classData));
    const word = [...c.querySelectorAll("tspan")].find((t) => t.textContent === "total");
    expect(word?.getAttribute("font-weight")).toBe("700");
  });
});

describe("a styled line label (#282)", () => {
  const pill = (text: string, style?: Parameters<typeof pillSize>[1]) =>
    render(
      <LabelPill
        point={{ x: 0, y: 0 }}
        text={text}
        style={style}
        color="red"
        editing={false}
        onDoubleClick={() => {}}
        onCommitText={() => {}}
        onWriteText={() => {}}
      />,
    ).container;

  it("draws its runs on the patch, the patch at the whole size", () => {
    const c = pill("calls now", { size: "L", spans: [{ from: 0, to: 5, bold: true }] });
    const patch = c.querySelector(".rounded-\\[2px\\]");
    expect(styleOf(patch)).toContain("font-size: 15px");
    expect(holding(c, "calls")).toHaveStyle({ fontWeight: "700" });
  });

  it("with no style the label is the bare string", () => {
    const c = pill("calls");
    expect(c.querySelector(".rounded-\\[2px\\]")?.innerHTML).toBe("calls");
  });

  it("its patch is measured at its sizes: 1.5 × the size tall, the padding kept", () => {
    expect(pillSize("calls").height).toBe(16.5);
    expect(pillSize("calls").width).toBeCloseTo(5 * 11 * 0.6 + 10);
    const big = pillSize("calls", { size: "XL" });
    expect(big.height).toBeCloseTo(1.5 * 22);
    expect(big.width).toBeCloseTo(5 * 22 * 0.6 + 10);
    const word = pillSize("go far", { spans: [{ from: 3, to: 6, size: "XL" }] });
    expect(word.width).toBeCloseTo(3 * 11 * 0.6 + 3 * 22 * 0.6 + 10);
    expect(word.height).toBeCloseTo(1.5 * 22);
  });
});
