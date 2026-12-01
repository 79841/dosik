import { describe, expect, it } from "vitest";

import { DECOR, tagWidth } from "../nodeDecor";
import {
  badgeBox,
  badgeLayout,
  contentLift,
  fragmentGuardBand,
  frameTitleBand,
  frameTitleRight,
  iconLabelBand,
  labelBox,
  labelLineHeights,
  NODE_LABEL,
  nodeDecorLayout,
  nodeLabelLayout,
} from "../nodeLayout";
import { BORDER_TITLE, FRAGMENT_GUARD, ICON_LABEL_H } from "../palette";
import { createShapeNode } from "../store/nodeFactory";
import { runsText, runsWidth, textWidth } from "../textLayout";
import type { NodeTextStyles } from "../textStyle";
import type { DiagramNode, ShapeKind } from "../types";

const node = (
  shape: ShapeKind,
  data: Partial<DiagramNode["data"]>,
  width = 160,
  height = 56,
): DiagramNode => {
  const n = createShapeNode(shape, { x: 0, y: 0 }, { label: "Checkout service", width, height });
  return { ...n, data: { ...n.data, ...data } } as DiagramNode;
};

/** the gap kept between a badge and the content it moves */
const GAP = 3;

describe("content moves down to clear its tag (#210)", () => {
  it("a label running under the tag of a short box moves down just past it", () => {
    const n = node("rect", { badge: "beta" });
    const lift = contentLift(n, 160, 56);
    const tag = badgeBox(badgeLayout("beta", "rect", 160, 56));
    // centred, the line would start at 28 - 16.5/2
    expect(lift).toBeCloseTo(tag.y + tag.height + GAP - (28 - NODE_LABEL.lineHeight / 2), 5);
    const label = nodeLabelLayout(n, 160, 56)!;
    expect(label.centerY).toBeCloseTo(28 + lift, 5);
    expect(labelBox(label).y).toBeCloseTo(tag.y + tag.height + GAP, 5);
  });

  it("only what runs under the badge counts — an icon beside it and a label below it stay put", () => {
    // 160×80: the icon sits centred over the label, clear of the corner tag,
    // and the label is far below the tag
    const n = node("rect", { badge: "beta", icon: "cloud" }, 160, 80);
    expect(contentLift(n, 160, 80)).toBe(0);
  });

  it("on a diamond the content moves only as far as the outline keeps it inside", () => {
    const n = node("diamond", { badge: "beta", label: "Checkout service" }, 140, 56);
    const label = nodeLabelLayout(n, 140, 56)!;
    const box = labelBox(label);
    // every line's lower corners stay inside |x-70|/70 + |y-28|/28 <= 1
    label.lines.forEach((line, i) => {
      const y = box.y + (i + 1) * label.lineHeight;
      const half = textWidth(line, label.fontSize) / 2;
      expect(Math.abs(half) / 70 + Math.abs(y - 28) / 28, line).toBeLessThanOrEqual(1);
    });
  });

  it("a short label clear of the tag stays centred", () => {
    const n = node("rect", { badge: "beta", label: "API" });
    expect(contentLift(n, 160, 56)).toBe(0);
    expect(nodeLabelLayout(n, 160, 56)!.centerY).toBe(28);
  });

  it("a tall box keeps its content centred — it already clears the tag", () => {
    expect(contentLift(node("rect", { badge: "beta" }), 160, 84)).toBe(0);
  });

  it("content that does not fit its shape even where it is stays there", () => {
    // three lines in a short diamond already cross its outline
    const n = node("diamond", { badge: "2", label: "Payment approved by bank?" }, 140, 70);
    expect(contentLift(n, 140, 70)).toBe(0);
  });

  it("no badge, or a step circle on the corner, moves nothing", () => {
    expect(contentLift(node("rect", {}), 160, 56)).toBe(0);
    expect(contentLift(node("rect", { badge: "2" }), 160, 56)).toBe(0);
  });

  it("a step circle that reaches into the label moves it too", () => {
    // a diamond's circle rides its top-right edge, near the first line
    const n = node("diamond", { badge: "2", label: "Payment approved?" }, 140, 90);
    expect(contentLift(n, 140, 90)).toBeGreaterThan(0);
  });

  it("the move stops where the box's bottom begins", () => {
    // two lines: room for part of the move only
    const two = node("rect", { badge: "beta", label: "Checkout service and more" }, 160, 56);
    const box = labelBox(nodeLabelLayout(two, 160, 56)!);
    expect(box.y + box.height).toBeCloseTo(56 - 4, 5);
    // three lines already fill the box: nothing moves
    const three = node("rect", { badge: "beta", label: "A label long enough to need three lines" });
    expect(contentLift(three, 160, 56)).toBe(0);
  });

  it("a box with nothing but its badge has nothing to move", () => {
    expect(contentLift(node("rect", { badge: "beta", label: "" }), 160, 56)).toBe(0);
  });

  it("a description alone under the label moves with it", () => {
    const n = node("rect", { badge: "beta", label: "Checkout service", description: "edge" });
    const lift = contentLift(n, 160, 56);
    expect(lift).toBeGreaterThan(0);
    const moved = nodeDecorLayout(n, 160, 56)!;
    const still = nodeDecorLayout({ ...n, data: { ...n.data, badge: undefined } }, 160, 56)!;
    expect(moved.icon).toBeNull();
    expect(moved.label!.centerY).toBeCloseTo(still.label!.centerY + lift, 5);
    expect(moved.description!.centerY).toBeCloseTo(still.description!.centerY + lift, 5);
  });

  it("a decorated box moves its icon, label and description together", () => {
    const n = node("rect", {
      badge: "beta",
      label: "Checkout",
      icon: "cloud",
      description: "edge",
    });
    const lift = contentLift(n, 160, 56);
    expect(lift).toBeGreaterThan(0);
    const moved = nodeDecorLayout(n, 160, 56)!;
    const still = nodeDecorLayout({ ...n, data: { ...n.data, badge: undefined } }, 160, 56)!;
    expect(moved.icon!.y).toBeCloseTo(still.icon!.y + lift, 5);
    expect(moved.label!.centerY).toBeCloseTo(still.label!.centerY + lift, 5);
    expect(moved.description!.centerY).toBeCloseTo(still.description!.centerY + lift, 5);
  });
});

describe("a frame's title leaves room for its tag (#210)", () => {
  it("the title band stops short of a tag set into the border", () => {
    expect(frameTitleRight({ shape: "frame", badge: undefined })).toBe(BORDER_TITLE.inset);
    expect(frameTitleRight({ shape: "frame", badge: "2" })).toBe(BORDER_TITLE.inset);
    // the title's patch reaches the tag: no stray dash between them
    expect(frameTitleRight({ shape: "frame", badge: "edge" })).toBe(
      BORDER_TITLE.inset + tagWidth("edge"),
    );
  });

  it("a long title is cut before the tag", () => {
    const f = node("frame", { label: "x".repeat(200), badge: "edge" }, 400, 300);
    const title = labelBox(nodeLabelLayout(f, 400, 300)!);
    const tag = badgeBox(badgeLayout("edge", "frame", 400, 300));
    expect(title.x + title.width).toBeLessThanOrEqual(tag.x - BORDER_TITLE.padX + 1e-9);
    expect(tag.height).toBe(DECOR.tagHeight);
  });
});

describe("styled names and descriptions are laid out letter by letter (#282)", () => {
  // "Charges cards" — "cards" bold and XL
  const bigWord = { spans: [{ from: 8, to: 13, bold: true, size: "XL" as const }] };
  const styled = (
    textStyles: NodeTextStyles,
    data: Partial<DiagramNode["data"]> = {},
    w = 160,
    h = 84,
  ) => node("rect", { label: "Charges cards", ...data, textStyles }, w, h);

  it("a bold XL word in a name: runs per line, the line as tall as its biggest letter", () => {
    const label = nodeLabelLayout(styled({ label: bigWord }), 160, 84)!;
    expect(label.fontSize).toBe(12);
    expect(label.runs).toHaveLength(1);
    expect(label.runs![0]!.runs.map((r) => [r.text, r.px, r.bold])).toEqual([
      ["Charges ", 12, false],
      ["cards", 24, true],
    ]);
    expect(label.runs![0]!.px).toBe(24);
    expect(labelLineHeights(label)).toEqual([24 * 1.375]);
    const box = labelBox(label);
    expect(box.width).toBeCloseTo(runsWidth(label.runs![0]!.runs));
    expect(box.height).toBeCloseTo(24 * 1.375);
    expect(label.lines).toEqual(["Charges cards"]);
  });

  it("a narrow box wraps the big word to its own taller line", () => {
    const label = nodeLabelLayout(styled({ label: bigWord }, {}, 100, 84), 100, 84)!;
    expect(label.runs!.map((l) => [runsText(l.runs), l.px])).toEqual([
      ["Charges", 12],
      ["cards", 24],
    ]);
    expect(labelLineHeights(label)).toEqual([12 * 1.375, 24 * 1.375]);
    // centred as a block in the box
    const box = labelBox(label);
    expect(box.y + box.height / 2).toBeCloseTo(42);
  });

  it("a description takes its own styles at its own size (11)", () => {
    const decor = nodeDecorLayout(
      node(
        "rect",
        {
          label: "Pay",
          description: "Charges cards",
          textStyles: { description: bigWord },
        },
        200,
        120,
      ),
      200,
      120,
    )!;
    expect(decor.description!.fontSize).toBe(11);
    expect(decor.description!.runs![0]!.runs.map((r) => [r.text, r.px, r.bold])).toEqual([
      ["Charges ", 11, false],
      ["cards", 22, true],
    ]);
    expect(decor.label!.runs).toBeUndefined();
    // the label sits above the taller description, the two centred as one stack
    const label = labelBox(decor.label!);
    const desc = labelBox(decor.description!);
    expect(desc.y).toBeCloseTo(label.y + label.height + DECOR.descriptionGap);
    expect((label.y + desc.y + desc.height) / 2).toBeCloseTo(60);
  });

  it("a style that only sizes the whole text is plain text at that size", () => {
    const label = nodeLabelLayout(styled({ label: { size: "L" } }), 160, 84)!;
    expect(label.runs).toBeUndefined();
    expect(label).toMatchObject({ fontSize: 16, lineHeight: 16 * 1.375, lines: ["Charges cards"] });
  });

  it("a line all smaller than the whole text keeps the whole text's height — the canvas box is set at it", () => {
    const label = nodeLabelLayout(
      node("rect", {
        label: "ab\ncd",
        textStyles: { label: { size: "XL", spans: [{ from: 0, to: 2, size: "S" }] } },
      }),
      160,
      56,
    )!;
    expect(label.runs!.map((l) => l.px)).toEqual([24, 24]);
    expect(label.runs![0]!.runs[0]!.px).toBe(10);
  });

  it("with no style the layout is the plain one, unchanged", () => {
    const plain = nodeLabelLayout(node("rect", { label: "Charges cards" }), 160, 84)!;
    expect(plain.runs).toBeUndefined();
    expect(plain).toEqual({
      lines: ["Charges cards"],
      x: 80,
      centerY: 42,
      anchor: "middle",
      fontSize: 12,
      fontWeight: 600,
      lineHeight: NODE_LABEL.lineHeight,
    });
  });

  it("a big word under a tag moves the content down past it, as measured at its size", () => {
    const n = node(
      "rect",
      {
        label: "Go cards",
        badge: "beta",
        textStyles: { label: { spans: [{ from: 3, to: 8, size: "XL" }] } },
      },
      160,
      70,
    );
    const lift = contentLift(n, 160, 70);
    const label = labelBox(nodeLabelLayout(n, 160, 70)!);
    const tag = badgeBox(badgeLayout("beta", "rect", 160, 70));
    expect(lift).toBeGreaterThan(0);
    expect(label.y).toBeCloseTo(tag.y + tag.height + GAP, 5);
  });
});

describe("bands grow with the whole text's size (#282, #274 D6)", () => {
  it("band heights at the text's own size are the bands as they were", () => {
    expect(frameTitleBand(12)).toBe(BORDER_TITLE.height);
    expect(fragmentGuardBand(11)).toBe(FRAGMENT_GUARD.height);
    expect(iconLabelBand(12)).toBe(ICON_LABEL_H);
    expect(frameTitleBand(24)).toBe(32);
    expect(fragmentGuardBand(22)).toBe(36);
    expect(iconLabelBand(24)).toBe(44);
  });

  it("a frame's XL title stays centred on the border", () => {
    const f = node("frame", { label: "VPC", textStyles: { label: { size: "XL" } } }, 400, 300);
    const title = nodeLabelLayout(f, 400, 300)!;
    expect(title).toMatchObject({ fontSize: 24, centerY: 0 });
  });

  it("a fragment's XL condition is centred in its band, the band's top kept", () => {
    const g = node("fragment", { label: "[ok]", textStyles: { label: { size: "XL" } } }, 300, 200);
    const guard = nodeLabelLayout(g, 300, 200)!;
    expect(guard.fontSize).toBe(22);
    expect(guard.centerY).toBeCloseTo(FRAGMENT_GUARD.top + fragmentGuardBand(22) / 2);
  });

  it("an icon's XL name band keeps its top and grows down", () => {
    const i = node("icon", { label: "DB", textStyles: { label: { size: "XL" } } }, 96, 96);
    const name = nodeLabelLayout(i, 96, 96)!;
    expect(name.fontSize).toBe(24);
    expect(name.centerY).toBeCloseTo(96 - ICON_LABEL_H + iconLabelBand(24) / 2);
  });

  it("an icon's styled name is cut with an ellipsis like a plain one", () => {
    const i = node(
      "icon",
      {
        label: "Payments Gateway",
        textStyles: { label: { spans: [{ from: 0, to: 8, bold: true }] } },
      },
      96,
      96,
    );
    const name = nodeLabelLayout(i, 96, 96)!;
    expect(name.runs).toHaveLength(1);
    expect(runsText(name.runs![0]!.runs).endsWith("…")).toBe(true);
    expect(name).toMatchObject({ x: 4, anchor: "start" });
  });
});
