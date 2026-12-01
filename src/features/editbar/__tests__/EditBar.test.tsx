import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { beforeEach, describe, expect, it } from "vitest";

import { ICON_IDS } from "../../../shared/lib/iconIds";
import {
  ISLAND_INSET,
  SHAPE_STRIP_WIDTH,
  ZOOM_ISLAND_HEIGHT,
  ZOOM_ISLAND_WIDTH,
} from "../../../shared/lib/editorLayout";
import { FOCUS_RING } from "../../../shared/lib/palette";
import { useDiagramStore } from "../../../shared/lib/store";
import { MARKER_REF_X } from "../../canvas/edgeMarkers";
import type { MarkerShape } from "../../../shared/lib/types";
import { EDIT_BAR_BOTTOM, EditBar, editBarPlacement } from "../EditBar";
import { MARKER_OPTIONS } from "../sections";
import { useCanvasUiStore } from "../../canvas/canvasUiStore";

/** the bar, with one of its sections opened — what a click on that button does */
const renderBar = (section?: string) => {
  const view = render(<EditBar />);
  if (section) fireEvent.click(screen.getByRole("button", { name: section }));
  return view;
};

/**
 * Canvas selection can't be driven in this environment (coordinate clicks don't
 * reach the Tauri webview and there is no select-all shortcut), so the selected
 * lifeline's sections are covered here instead of by a visual check. These
 * were the inspector's tests; the sections moved into the edit bar (#159).
 */
const selectLifeline = (opts: { second?: boolean } = {}) => {
  useDiagramStore
    .getState()
    .loadDoc({ version: 1, title: "Untitled Diagram", nodes: [], edges: [] }, null);
  const ops = [
    {
      op: "add_node" as const,
      node: { id: "l", label: "API", shape: "lifeline" as const, x: 0, y: 0 },
    },
    { op: "add_activation" as const, lifeline: "l", y0: 100, y1: 180 },
  ];
  useDiagramStore.getState().applyOps(
    opts.second
      ? [
          ...ops,
          {
            op: "add_node" as const,
            node: { id: "l2", label: "DB", shape: "lifeline" as const, x: 300, y: 0 },
          },
        ]
      : ops,
  );
  useDiagramStore.setState((s) => ({ nodes: s.nodes.map((n) => ({ ...n, selected: true })) }));
};

describe("edit bar placement — centered on the canvas, clear of the zoom island (#219 D9, T5)", () => {
  it("wide canvas: centered 12 from the bottom, max width is the strip up to the zoom island", () => {
    expect(editBarPlacement(892, 360)).toEqual({ left: 266, bottom: 12, maxWidth: 707 });
    expect(EDIT_BAR_BOTTOM).toBe(12);
  });

  it("stays inside the strip when centering would touch the zoom island — pushed left", () => {
    const { left, bottom, maxWidth } = editBarPlacement(600, 400);
    expect({ left, bottom }).toEqual({ left: 27, bottom: 12 });
    // its right end stops 8px short of the zoom island (153 wide, 12 in)
    expect(left + 400).toBe(600 - 12 - ZOOM_ISLAND_WIDTH - 8);
    expect(maxWidth).toBe(415);
  });

  it("moves to the row above the zoom island when the strip is narrower than 260 — from the shape bar's right to the canvas edge — 960 window + sidebar + panel", () => {
    // left from the shape strip's right edge + 8 (12 + 40 + 8): a two-row bar
    // reaches the strip's bottom on a short canvas (#219)
    expect(editBarPlacement(412, 340)).toEqual({ left: 60, bottom: 56, maxWidth: 340 });
    // the row above the zoom island: 12 + 36 + 8
    expect(editBarPlacement(412, 340).bottom).toBe(12 + ZOOM_ISLAND_HEIGHT + 8);
  });

  it("a bar on the row above the island never covers the shape bar, at any width — left ≥ 12 + 40 + 8 (#219)", () => {
    for (const width of [0, 120, 240, 340, 500]) {
      expect(editBarPlacement(412, width).left).toBeGreaterThanOrEqual(
        ISLAND_INSET + SHAPE_STRIP_WIDTH + 8,
      );
    }
    // a narrow bar still centres on the canvas when the centre clears the strip
    expect(editBarPlacement(412, 120).left).toBe(206 - 60);
  });

  it("centers when the bar width isn't known yet (0)", () => {
    expect(editBarPlacement(892, 0).left).toBe(446);
  });

  it("max width doesn't depend on bar width — position and size don't change each other", () => {
    for (const width of [0, 200, 400, 900]) {
      expect(editBarPlacement(892, width).maxWidth).toBe(707);
      expect(editBarPlacement(412, width).maxWidth).toBe(340);
    }
  });

  it("starts a bar wider than the strip at the strip's left end (it wraps)", () => {
    expect(editBarPlacement(892, 900).left).toBe(12);
  });
});

describe("edit bar — Activations", () => {
  beforeEach(() => selectLifeline());

  it("shows start and end inputs per bar for a single selected lifeline", () => {
    renderBar("Activations");
    expect(screen.getByRole("dialog", { name: "Activations" })).toBeInTheDocument();
    expect(screen.getByLabelText("Activation 1 start")).toHaveValue(100);
    expect(screen.getByLabelText("Activation 1 end")).toHaveValue(180);
  });

  it("has no section when several lifelines are selected", () => {
    selectLifeline({ second: true });
    render(<EditBar />);
    expect(screen.queryByRole("button", { name: "Activations" })).not.toBeInTheDocument();
  });

  it("writes an edited number to the store", async () => {
    const user = userEvent.setup();
    renderBar("Activations");
    const start = screen.getByLabelText("Activation 1 start");
    await user.clear(start);
    await user.type(start, "120");
    // Typing doesn't touch the store — commits once on blur/Enter
    expect(useDiagramStore.getState().nodes[0]?.data.activations?.[0]?.y0).toBe(100);
    await user.tab();
    expect(useDiagramStore.getState().nodes[0]?.data.activations?.[0]?.y0).toBe(120);
  });

  it("pulls out-of-range values inside the line instead of rejecting them", async () => {
    const user = userEvent.setup();
    renderBar("Activations");
    const start = screen.getByLabelText("Activation 1 start");
    await user.clear(start);
    await user.type(start, "9999");
    await user.tab();
    // Lifeline height 360, min height 8 → start caps at 352
    expect(useDiagramStore.getState().nodes[0]?.data.activations?.[0]).toEqual({
      y0: 352,
      y1: 360,
    });
  });

  it("the bar's Add activation adds a bar and ✕ removes it — no Add row in the popover (#281)", async () => {
    const user = userEvent.setup();
    renderBar("Activations");
    expect(screen.queryByText("+ Add activation")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Add activation" }));
    expect(useDiagramStore.getState().nodes[0]?.data.activations).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: "Activations" }));
    await user.click(screen.getByLabelText("Remove activation 1"));
    const bars = useDiagramStore.getState().nodes[0]?.data.activations;
    expect(bars).toHaveLength(1);
    expect(bars?.[0]?.y0).toBeGreaterThanOrEqual(180);
  });

  it("undoes one typing session with one undo", async () => {
    const user = userEvent.setup();
    renderBar("Activations");
    const start = screen.getByLabelText("Activation 1 start");
    await user.clear(start);
    await user.type(start, "150");
    await user.tab();
    expect(useDiagramStore.getState().nodes[0]?.data.activations?.[0]?.y0).toBe(150);
    useDiagramStore.getState().undo();
    expect(useDiagramStore.getState().nodes[0]?.data.activations?.[0]?.y0).toBe(100);
  });

  it("keeps the value when left empty", async () => {
    const user = userEvent.setup();
    renderBar("Activations");
    const start = screen.getByLabelText("Activation 1 start");
    await user.clear(start);
    await user.tab();
    expect(useDiagramStore.getState().nodes[0]?.data.activations?.[0]?.y0).toBe(100);
  });

  it("disables the bar's Add activation when there's no room, and says why (#281)", async () => {
    const user = userEvent.setup();
    renderBar();
    expect(screen.getByRole("button", { name: "Add activation" })).toBeEnabled();
    // Fill a 360-tall lifeline to the end
    for (let i = 0; i < 8; i += 1) {
      const add = screen.queryByRole("button", { name: "Add activation" });
      if (!add) break;
      await user.click(add);
    }
    const full = screen.getByRole("button", { name: /no room left on this lifeline/ });
    expect(full).toBeDisabled();
  });

  it("has no section for non-lifeline shapes", () => {
    useDiagramStore
      .getState()
      .loadDoc({ version: 1, title: "Untitled Diagram", nodes: [], edges: [] }, null);
    useDiagramStore
      .getState()
      .applyOps([{ op: "add_node", node: { id: "b", label: "Box", x: 0, y: 0 } }]);
    useDiagramStore.setState((s) => ({ nodes: s.nodes.map((n) => ({ ...n, selected: true })) }));
    render(<EditBar />);
    expect(screen.queryByRole("button", { name: "Activations" })).not.toBeInTheDocument();
  });
});

describe("edit bar — Destroy marker", () => {
  beforeEach(() => selectLifeline());

  it("is off by default with no y input", () => {
    renderBar("Activations");
    expect(screen.getByLabelText("Destroy marker")).not.toBeChecked();
    expect(screen.queryByLabelText("Destroy y")).not.toBeInTheDocument();
  });

  it("turning it on fills in a default y and shows the input", async () => {
    const user = userEvent.setup();
    renderBar("Activations");
    await user.click(screen.getByLabelText("Destroy marker"));
    const y = useDiagramStore.getState().nodes[0]?.data.destroyY;
    expect(y).toBeGreaterThanOrEqual(40);
    expect(screen.getByLabelText("Destroy y")).toBeInTheDocument();
  });

  it("turning it off clears the value", async () => {
    const user = userEvent.setup();
    renderBar("Activations");
    const toggle = screen.getByLabelText("Destroy marker");
    await user.click(toggle);
    await user.click(toggle);
    expect(useDiagramStore.getState().nodes[0]?.data.destroyY).toBeUndefined();
  });

  it("explains why when the lifeline shrinks and the marker isn't drawn", async () => {
    const user = userEvent.setup();
    renderBar("Activations");
    await user.click(screen.getByLabelText("Destroy marker"));
    expect(screen.queryByText(/Outside the line/)).not.toBeInTheDocument();
    // Same as a canvas resize — shorter than the saved value (270)
    act(() => {
      useDiagramStore.getState().applyOps([{ op: "update_node", id: "l", set: { height: 200 } }]);
    });
    expect(screen.getByText(/Outside the line/)).toBeInTheDocument();
    // The value itself must remain so it comes back when lengthened again
    expect(useDiagramStore.getState().nodes[0]?.data.destroyY).toBe(270);
  });

  it("commits the y input on blur and ignores out-of-range values", async () => {
    const user = userEvent.setup();
    renderBar("Activations");
    await user.click(screen.getByLabelText("Destroy marker"));
    const input = screen.getByLabelText("Destroy y");
    await user.clear(input);
    await user.type(input, "300");
    await user.tab();
    expect(useDiagramStore.getState().nodes[0]?.data.destroyY).toBe(300);

    await user.clear(input);
    await user.type(input, "9999");
    await user.tab();
    expect(useDiagramStore.getState().nodes[0]?.data.destroyY).toBe(300);
  });
});

describe("edit bar — alignment helpers, in Arrange (#281)", () => {
  const selectLifelines = (n: number) => {
    useDiagramStore
      .getState()
      .loadDoc({ version: 1, title: "Untitled Diagram", nodes: [], edges: [] }, null);
    useDiagramStore.getState().applyOps(
      Array.from({ length: n }, (_, i) => ({
        op: "add_node" as const,
        node: {
          id: `l${i}`,
          label: `L${i}`,
          shape: "lifeline" as const,
          x: i * 200 + i * 13,
          y: i * 30,
        },
      })),
    );
    useDiagramStore.setState((s) => ({ nodes: s.nodes.map((x) => ({ ...x, selected: true })) }));
  };

  it("has no alignment for a single lifeline — and no Align button of its own", () => {
    selectLifelines(1);
    renderBar("Arrange");
    expect(screen.queryByRole("button", { name: "Align" })).not.toBeInTheDocument();
    expect(screen.queryByText("Align tops")).not.toBeInTheDocument();
  });

  it("with two: only Align tops, Distribute disabled", () => {
    selectLifelines(2);
    renderBar("Arrange");
    expect(screen.getByText("Align tops")).toBeEnabled();
    expect(screen.getByText("Distribute")).toBeDisabled();
  });

  it("with three: Distribute is enabled and spaces them evenly", async () => {
    const user = userEvent.setup();
    selectLifelines(3);
    renderBar("Arrange");
    await user.click(screen.getByText("Distribute"));
    const xs = useDiagramStore.getState().nodes.map((n) => n.position.x);
    expect(xs[2]! - xs[1]!).toBe(xs[1]! - xs[0]!);
  });

  it("Align tops aligns header y", async () => {
    const user = userEvent.setup();
    selectLifelines(3);
    renderBar("Arrange");
    await user.click(screen.getByText("Align tops"));
    const ys = useDiagramStore.getState().nodes.map((n) => n.position.y);
    expect(new Set(ys).size).toBe(1);
  });
});

describe("edit bar — Fragment / Order", () => {
  const selectFragment = () => {
    useDiagramStore
      .getState()
      .loadDoc({ version: 1, title: "Untitled Diagram", nodes: [], edges: [] }, null);
    useDiagramStore.getState().applyOps([
      { op: "add_node", node: { id: "f", label: "cond", shape: "fragment", x: 0, y: 0 } },
      { op: "add_node", node: { id: "b", label: "B", x: 600, y: 0 } },
    ]);
    useDiagramStore.setState((s) => ({
      nodes: s.nodes.map((n) => ({ ...n, selected: n.id === "f" })),
    }));
  };

  beforeEach(selectFragment);

  it("writes a changed kind to the store", async () => {
    const user = userEvent.setup();
    renderBar("Fragment");
    await user.selectOptions(screen.getByLabelText("Fragment kind"), "loop");
    expect(useDiagramStore.getState().nodes[0]?.data.fragmentKind).toBe("loop");
  });

  it("lets the branch count be picked only for alt", async () => {
    const user = userEvent.setup();
    const view = renderBar("Fragment");
    expect(screen.getByLabelText("Branches")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Fragment kind"), "opt");
    view.rerender(<EditBar />);
    expect(screen.queryByLabelText("Branches")).not.toBeInTheDocument();
  });

  it("the selects show the design system's keyboard ring", () => {
    renderBar("Fragment");
    for (const name of ["Fragment kind", "Branches"]) {
      expect(screen.getByLabelText(name)).toHaveClass(...FOCUS_RING.split(" "));
    }
  });

  it("applies a changed branch count", async () => {
    const user = userEvent.setup();
    renderBar("Fragment");
    await user.selectOptions(screen.getByLabelText("Branches"), "4");
    expect(useDiagramStore.getState().nodes[0]?.data.branches).toBe(4);
  });

  it("Bring to front / Send to back, in Arrange, change z — and Arrange stays open", async () => {
    const user = userEvent.setup();
    renderBar("Arrange");
    const zOf = (id: string) => useDiagramStore.getState().nodes.find((n) => n.id === id)?.zIndex;
    await user.click(screen.getByRole("button", { name: "Bring to front" }));
    expect(zOf("f")).toBeGreaterThan(zOf("b") ?? 0);
    await user.click(screen.getByRole("button", { name: "Send to back" }));
    expect(zOf("f")).toBeLessThan(zOf("b") ?? 0);
    expect(screen.getByRole("dialog", { name: "Arrange" })).toBeInTheDocument();
  });

  it("has no Fragment section for a lifeline selection", () => {
    selectLifeline();
    render(<EditBar />);
    expect(screen.queryByRole("button", { name: "Fragment" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Arrange" })).toBeInTheDocument();
  });
});

describe("MARKER_OPTIONS", () => {
  // This array is `{ id: MarkerShape }[]`, so the type checker can't catch a missing element.
  // We've already left one out three times in places like this — tie it to the union here.
  it("covers every MarkerShape", () => {
    const covered = new Set(MARKER_OPTIONS.map((m) => m.id));
    const all = Object.keys(MARKER_REF_X) as MarkerShape[];

    expect([...all].filter((shape) => !covered.has(shape))).toEqual([]);
  });
});

describe("icon node section (#9)", () => {
  const selectIcon = (icon?: string) => {
    useDiagramStore
      .getState()
      .loadDoc({ version: 1, title: "Untitled Diagram", nodes: [], edges: [] }, null);
    useDiagramStore
      .getState()
      .applyOps([{ op: "add_node", node: { id: "i", label: "DB", shape: "icon", x: 0, y: 0 } }]);
    useDiagramStore.setState((s) => ({
      nodes: s.nodes.map((n) => ({
        ...n,
        selected: true,
        data: { ...n.data, ...(icon ? { icon } : {}) },
      })),
    }));
  };

  /** the glyph grid the panel opens — the same picking as the left rail's Icons group */
  const grid = () => within(screen.getByRole("group", { name: "Icons" }));

  it("picks an icon from a grid like the left rail — the current one is the pressed cell, clicking changes it", async () => {
    const user = userEvent.setup();
    selectIcon();
    renderBar("Icon");
    // every glyph is a cell, not a list item
    expect(screen.queryByRole("combobox", { name: "Icon" })).toBeNull();
    expect(grid().getAllByRole("button")).toHaveLength(ICON_IDS.length);
    expect(grid().getByRole("button", { name: "Server" })).toHaveAttribute("aria-pressed", "true");
    await user.click(grid().getByRole("button", { name: "Database" }));
    expect(useDiagramStore.getState().nodes[0]!.data.icon).toBe("database");
    expect(grid().getByRole("button", { name: "Database" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("icon nodes have no None cell — the glyph is the node", () => {
    selectIcon();
    renderBar("Icon");
    expect(grid().queryByRole("button", { name: "None" })).toBeNull();
  });

  it("shows an unknown id as an 'Unknown' cell, and picking turns it into a known id", async () => {
    const user = userEvent.setup();
    selectIcon("future-icon");
    renderBar("Icon");
    expect(grid().getByRole("button", { name: "Unknown (future-icon)" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await user.click(grid().getByRole("button", { name: "Cloud" }));
    expect(useDiagramStore.getState().nodes[0]!.data.icon).toBe("cloud");
  });

  it("has no Icon section for nodes that are neither icon nor box", () => {
    useDiagramStore
      .getState()
      .loadDoc({ version: 1, title: "Untitled Diagram", nodes: [], edges: [] }, null);
    useDiagramStore
      .getState()
      .applyOps([{ op: "add_node", node: { id: "r", label: "R", shape: "text", x: 0, y: 0 } }]);
    useDiagramStore.setState((s) => ({ nodes: s.nodes.map((n) => ({ ...n, selected: true })) }));
    render(<EditBar />);
    expect(screen.queryByRole("button", { name: "Icon" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Icon")).not.toBeInTheDocument();
  });
});

describe("editing box decorations (#160)", () => {
  const selectBox = () => {
    useDiagramStore.getState().loadDoc({ version: 1, title: "T", nodes: [], edges: [] }, null);
    useDiagramStore
      .getState()
      .applyOps([{ op: "add_node", node: { id: "b", label: "Orders", x: 0, y: 0 } }]);
    useDiagramStore.setState((s) => ({ nodes: s.nodes.map((n) => ({ ...n, selected: true })) }));
  };
  const data = () => useDiagramStore.getState().nodes[0]!.data;

  it("adds an icon to a box and takes it off with Remove in the title (#281)", async () => {
    const user = userEvent.setup();
    selectBox();
    renderBar("Icon");
    const grid = within(screen.getByRole("group", { name: "Icons" }));
    expect(grid.queryByRole("button", { name: "None" })).toBeNull();
    await user.click(grid.getByRole("button", { name: "Database" }));
    expect(data().icon).toBe("database");
    await user.click(screen.getByRole("button", { name: "Remove" }));
    expect(data().icon).toBeUndefined();
  });

  it("clicking the already-picked cell again doesn't stack undo steps", async () => {
    const user = userEvent.setup();
    selectBox();
    renderBar("Icon");
    const grid = within(screen.getByRole("group", { name: "Icons" }));
    await user.click(grid.getByRole("button", { name: "Database" }));
    const past = useDiagramStore.getState().past.length;
    await user.click(grid.getByRole("button", { name: "Database" }));
    expect(useDiagramStore.getState().past.length).toBe(past);
  });

  it("a box, a frame and a class have no text fields — their texts are typed on the canvas (#281); Text only styles them (#282)", () => {
    useDiagramStore.getState().loadDoc({ version: 1, title: "T", nodes: [], edges: [] }, null);
    useDiagramStore.getState().applyOps([
      { op: "add_node", node: { id: "b", label: "B", x: 0, y: 0 } },
      { op: "add_node", node: { id: "f", label: "VPC", shape: "frame", x: 300, y: 0 } },
      { op: "add_node", node: { id: "c", label: "C", shape: "class", x: 900, y: 0 } },
      { op: "add_node", node: { id: "e", label: "E", shape: "entity", x: 1200, y: 0 } },
    ]);
    for (const id of ["b", "f", "c", "e"]) {
      act(() => {
        useDiagramStore.setState((s) => ({
          nodes: s.nodes.map((n) => ({ ...n, selected: n.id === id })),
        }));
      });
      const view = renderBar();
      fireEvent.click(screen.getByRole("button", { name: "Text" }));
      const text = screen.getByRole("dialog", { name: "Text" });
      // its only fields are sizes in px — never the words themselves
      for (const field of within(text).queryAllByRole("textbox")) {
        expect(field.getAttribute("aria-label")).toMatch(/ size in px$/);
      }
      expect(screen.queryByRole("button", { name: "Columns" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Fields" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Members" })).toBeNull();
      view.unmount();
    }
  });
});

describe("when a frame is selected (#170 D8)", () => {
  beforeEach(() => {
    useDiagramStore
      .getState()
      .loadDoc({ version: 1, title: "Untitled Diagram", nodes: [], edges: [] }, null);
    useDiagramStore.getState().applyOps([
      { op: "add_node", node: { id: "f", label: "VPC", shape: "frame", x: 0, y: 0 } },
      { op: "add_node", node: { id: "a", label: "A", x: 600, y: 0 } },
    ]);
  });
  const pick = (ids: string[]) =>
    useDiagramStore.setState((s) => ({
      nodes: s.nodes.map((n) => ({ ...n, selected: ids.includes(n.id) })),
    }));

  it("has Color but no Shape — its title and badge are typed on the canvas (#281), Text styles the title (#282)", () => {
    pick(["f"]);
    renderBar();
    expect(screen.getByRole("button", { name: "Color" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Text" }));
    expect(
      within(screen.getByRole("dialog", { name: "Text" }))
        .getAllByRole("group")
        .map((g) => g.getAttribute("aria-label")),
    ).toEqual(["Name", "Name size"]);
    expect(screen.queryByRole("button", { name: "Shape" })).not.toBeInTheDocument();
  });
});

describe("edit bar — View image (#279)", () => {
  const PNG = "data:image/png;base64,iVBORw0KGgo=";
  const load = (shapes: { id: string; shape: string }[]) => {
    useDiagramStore
      .getState()
      .loadDoc({ version: 1, title: "Untitled Diagram", nodes: [], edges: [] }, null);
    useDiagramStore.getState().applyOps(
      shapes.map(({ id, shape }, i) => ({
        op: "add_node" as const,
        node: {
          id,
          label: id,
          shape: shape as never,
          x: i * 200,
          y: 0,
          ...(shape === "image" ? { src: PNG } : {}),
        },
      })),
    );
  };
  const select = (ids: string[]) =>
    useDiagramStore.setState((s) => ({
      nodes: s.nodes.map((n) => ({ ...n, selected: ids.includes(n.id) })),
    }));

  beforeEach(() => useCanvasUiStore.getState().setImageView(null));

  it("one image picked — the button follows Alt text and opens the view", () => {
    load([{ id: "img", shape: "image" }]);
    select(["img"]);
    renderBar();
    const buttons = screen.getAllByRole("button");
    const view = screen.getByRole("button", { name: "View image" });
    expect(buttons.indexOf(view)).toBe(
      buttons.indexOf(screen.getByRole("button", { name: "Alt text" })) + 1,
    );
    fireEvent.click(screen.getByRole("button", { name: "View image" }));
    expect(useCanvasUiStore.getState().imageView).toBe("img");
  });

  it("two images or a box — no button", () => {
    load([
      { id: "img", shape: "image" },
      { id: "img2", shape: "image" },
      { id: "box", shape: "rounded" },
    ]);
    select(["img", "img2"]);
    const { unmount } = renderBar();
    expect(screen.queryByRole("button", { name: "View image" })).toBeNull();
    unmount();
    select(["box"]);
    renderBar();
    expect(screen.queryByRole("button", { name: "View image" })).toBeNull();
  });
});

describe("the Class popover keeps Abstract only (#281)", () => {
  beforeEach(() => {
    useDiagramStore.getState().loadDoc({ version: 1, title: "T", nodes: [], edges: [] }, null);
    useDiagramStore
      .getState()
      .applyOps([
        { op: "add_node", node: { id: "c", label: "Order", shape: "class", x: 0, y: 0 } },
      ]);
    useDiagramStore.setState((s) => ({ nodes: s.nodes.map((n) => ({ ...n, selected: true })) }));
  });

  it("has no stereotype field — the stereotype is typed on the card from the Stereotype button", () => {
    renderBar("Class");
    const dialog = screen.getByRole("dialog", { name: "Class" });
    expect(within(dialog).queryByRole("textbox")).toBeNull();
    expect(within(dialog).getByRole("checkbox", { name: "Abstract" })).toBeInTheDocument();
  });

  it("ticking Abstract makes the class abstract", () => {
    renderBar("Class");
    fireEvent.click(screen.getByRole("checkbox", { name: "Abstract" }));
    expect(useDiagramStore.getState().nodes[0]?.data.isAbstract).toBe(true);
  });
});
