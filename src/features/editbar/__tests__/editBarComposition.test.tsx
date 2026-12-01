import { act, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { makeDoc, makeEdge, makeNode } from "../../../shared/lib/__tests__/testFixtures";
import { useDiagramStore } from "../../../shared/lib/store";
import type { DiagramNode, ShapeNodeData } from "../../../shared/lib/types";
import { EditBar } from "../EditBar";

const PNG = "data:image/png;base64,iVBORw0KGgo=";

const node = (id: string, data: Partial<ShapeNodeData>, x = 0): DiagramNode => {
  const n = makeNode({ id, x, shape: data.shape });
  return { ...n, data: { ...n.data, ...data } };
};

/** loads `nodes` (and a line between the first two when asked), selects `picked` */
const show = (nodes: DiagramNode[], picked: string[], line: "none" | "picked" = "none") => {
  const edges =
    line === "picked" && nodes.length >= 2
      ? [{ ...makeEdge({ id: "e", source: nodes[0]!.id, target: nodes[1]!.id }), selected: true }]
      : [];
  act(() => {
    useDiagramStore.getState().loadDoc(makeDoc(nodes, edges), null);
    useDiagramStore.setState((s) => ({
      nodes: s.nodes.map((n) => ({ ...n, selected: picked.includes(n.id) })),
      edges: s.edges.map((e) => ({ ...e, selected: line === "picked" })),
    }));
  });
  render(<EditBar />);
};

/** the bar's buttons by their own names (a tooltip's shortcut left out), in order */
const barButtons = (): string[] =>
  within(screen.getByRole("toolbar", { name: "Edit selection" }))
    .getAllByRole("button")
    .map(
      (b) =>
        document.getElementById(b.getAttribute("aria-labelledby") ?? "")?.firstChild?.textContent ??
        "",
    );

const LINE = [
  "Line color",
  "Line",
  "Path",
  "Arrowheads",
  "Labels",
  "Relation",
  "Reverse",
  "Reset path — undo the bends and label you moved",
];

describe("the edit bar's buttons for each selection (#281, Text after Color #282)", () => {
  const cases: [string, DiagramNode[], string[], string[]][] = [
    [
      "a box without description, badge or icon",
      [node("a", { shape: "rect" })],
      ["a"],
      ["Color", "Text", "Add description", "Add badge", "Icon", "Arrange", "Delete selection"],
    ],
    [
      "a box with them — the same buttons, Edit instead of Add",
      [node("a", { shape: "rect", description: "Charges", badge: "beta", icon: "server" })],
      ["a"],
      ["Color", "Text", "Edit description", "Edit badge", "Icon", "Arrange", "Delete selection"],
    ],
    [
      "a sticky note — as a box",
      [node("a", { shape: "sticky" })],
      ["a"],
      ["Color", "Text", "Add description", "Add badge", "Icon", "Arrange", "Delete selection"],
    ],
    [
      "a frame",
      [node("a", { shape: "frame" })],
      ["a"],
      ["Color", "Text", "Add badge", "Arrange", "Delete selection"],
    ],
    [
      "a text",
      [node("a", { shape: "text" })],
      ["a"],
      ["Color", "Text", "Arrange", "Delete selection"],
    ],
    [
      "an icon shape",
      [node("a", { shape: "icon", icon: "server" })],
      ["a"],
      ["Color", "Text", "Icon", "Arrange", "Delete selection"],
    ],
    [
      "a class",
      [node("a", { shape: "class" })],
      ["a"],
      [
        "Color",
        "Text",
        "Add stereotype",
        "Add attribute",
        "Add method",
        "Class",
        "Arrange",
        "Delete selection",
      ],
    ],
    [
      "an entity",
      [node("a", { shape: "entity" })],
      ["a"],
      ["Color", "Text", "Add field", "Arrange", "Delete selection"],
    ],
    [
      "a lifeline",
      [node("a", { shape: "lifeline" })],
      ["a"],
      ["Color", "Text", "Add activation", "Activations", "Arrange", "Delete selection"],
    ],
    [
      "a fragment",
      [node("a", { shape: "fragment" })],
      ["a"],
      ["Color", "Text", "Fragment", "Arrange", "Delete selection"],
    ],
    [
      "an image — no Color",
      [node("a", { shape: "image", src: PNG })],
      ["a"],
      ["Alt text", "View image", "Arrange", "Delete selection"],
    ],
    [
      "an image without its picture — nothing to view",
      [node("a", { shape: "image" })],
      ["a"],
      ["Alt text", "Arrange", "Delete selection"],
    ],
    [
      "several shapes — the parts are about one shape",
      [node("a", { shape: "rect" }), node("b", { shape: "class" }, 300)],
      ["a", "b"],
      ["Color", "Text", "Arrange", "Delete selection"],
    ],
    [
      "several shapes with an image — Color and Text stay",
      [node("a", { shape: "rect" }), node("b", { shape: "image", src: PNG }, 300)],
      ["a", "b"],
      ["Color", "Text", "Arrange", "Delete selection"],
    ],
  ];

  it.each(cases)("%s", (_, nodes, picked, buttons) => {
    show(nodes, picked);
    expect(barButtons()).toEqual(buttons);
  });

  it("a shape with a line — the mixed bar, whatever the shapes", () => {
    show([node("a", { shape: "class" }), node("b", { shape: "rect" }, 300)], ["a"], "picked");
    expect(barButtons()).toEqual(["Color", "Text", "Arrange", ...LINE, "Delete selection"]);
  });

  it("images alone have no Text — an image's one text is its alt text (#282)", () => {
    show(
      [node("a", { shape: "image", src: PNG }), node("b", { shape: "image", src: PNG }, 300)],
      ["a", "b"],
    );
    expect(barButtons()).toEqual(["Color", "Arrange", "Delete selection"]);
  });

  it("a line alone — unchanged", () => {
    show([node("a", { shape: "rect" }), node("b", { shape: "rect" }, 300)], [], "picked");
    expect(barButtons()).toEqual([...LINE, "Delete selection"]);
  });

  it("has no Shape button for any shape", () => {
    for (const shape of [
      "rect",
      "ellipse",
      "diamond",
      "class",
      "entity",
      "lifeline",
      "text",
    ] as const) {
      show([node("a", { shape })], ["a"]);
      expect(screen.queryByRole("button", { name: "Shape" })).toBeNull();
      act(() => document.body.replaceChildren());
    }
  });

  it("only an open popover's button is grey — the part buttons never press", () => {
    show([node("a", { shape: "rect", description: "Charges" })], ["a"]);
    const desc = screen.getByRole("button", { name: "Edit description" });
    expect(desc).not.toHaveAttribute("aria-pressed");
    expect(desc).not.toHaveAttribute("aria-expanded");
    expect(screen.getByRole("button", { name: "Arrange" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });
});
