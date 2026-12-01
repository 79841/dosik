import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { makeDoc } from "../../../shared/lib/__tests__/testFixtures";
import { useDiagramStore } from "../../../shared/lib/store";
import type { AgentOp } from "../../../shared/lib/types";
import { useCanvasUiStore } from "../canvasUiStore";
import { EdgeContextMenu } from "../EdgeContextMenu";
import { NodeContextMenu } from "../NodeContextMenu";
import { openShapeMenu } from "../selectionMenu";

const load = (ops: AgentOp[]) =>
  act(() => {
    useDiagramStore.getState().loadDoc(makeDoc([], []), null);
    useDiagramStore.getState().applyOps(ops);
  });
const data = (id: string) => useDiagramStore.getState().nodes.find((n) => n.id === id)!.data;
const edgeData = (id: string) => useDiagramStore.getState().edges.find((e) => e.id === id)!.data;
const past = () => useDiagramStore.getState().past.length;
const ui = () => useCanvasUiStore.getState();
const menuItems = (menu: HTMLElement) =>
  [...menu.querySelectorAll('[role^="menuitem"]')]
    .filter((el) => el.closest('[role="menu"]') === menu)
    .map((el) => el.querySelector("span.flex-1")?.textContent ?? el.textContent);
const openSub = (name: string) => {
  fireEvent.click(screen.getByRole("menuitem", { name }));
  return screen.getByRole("menu", { name });
};

const BOX: AgentOp = {
  op: "add_node",
  node: { id: "b", label: "Payments", description: "Charges", badge: "v2", x: 0, y: 0 },
};

const openOnText = (
  nodeId: string,
  textPart: "description" | "badge" | "stereotype" | "attributes",
  line?: number,
) =>
  act(() => {
    openShapeMenu({ target: null, nodeId, settle: true, clientX: 10, clientY: 10, textPart, line });
  });
const openOnShape = (nodeId: string, settle = true) =>
  act(() => {
    openShapeMenu({ target: null, nodeId, settle, clientX: 10, clientY: 10 });
  });

beforeEach(() => {
  act(() => {
    ui().setNodeMenu(null);
    ui().setEdgeMenu(null);
  });
});

describe("a text's menu: Size ›, Bold, Italic, Strikethrough for all of it (#282, Canvas-RightClick)", () => {
  it("sits between Edit and Remove", () => {
    load([BOX]);
    openOnText("b", "description");
    render(<NodeContextMenu />);
    expect(menuItems(screen.getByRole("menu", { name: "Description actions" }))).toEqual([
      "Edit description",
      "Size",
      "Bold",
      "Italic",
      "Strikethrough",
      "Remove description",
    ]);
    expect(screen.getByRole("menuitem", { name: "Size" })).toHaveAttribute("aria-haspopup", "menu");
  });

  it("the styles show their keys quietly — not read out, but as aria-keyshortcuts", () => {
    load([BOX]);
    openOnText("b", "description");
    render(<NodeContextMenu />);
    const bold = screen.getByRole("menuitemcheckbox", { name: "Bold" });
    expect(bold.getAttribute("aria-keyshortcuts")).toMatch(/\+B$/);
    expect(bold.querySelector('[aria-hidden="true"]:last-child')?.textContent).toMatch(/B$/);
    const strike = screen.getByRole("menuitemcheckbox", { name: "Strikethrough" });
    expect(strike.getAttribute("aria-keyshortcuts")).toMatch(/\+Shift\+X$/);
  });

  it("Bold makes all of that text bold in one undo step, ticks, and closes the menu", () => {
    load([BOX]);
    openOnText("b", "description");
    const view = render(<NodeContextMenu />);
    const before = past();
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Bold" }));
    expect(data("b").textStyles).toEqual({ description: { bold: true } });
    expect(past()).toBe(before + 1);
    expect(ui().nodeMenu).toBeNull();
    view.unmount();
    openOnText("b", "description");
    render(<NodeContextMenu />);
    expect(screen.getByRole("menuitemcheckbox", { name: "Bold" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByRole("menuitemcheckbox", { name: "Italic" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
  });

  it("Size › lists S M L XL in px from the text's own size, its own ticked, then Other…", () => {
    load([BOX]);
    openOnText("b", "description");
    render(<NodeContextMenu />);
    const size = openSub("Size");
    expect(
      within(size)
        .getAllByRole("menuitemradio")
        .map((r) => [r.textContent, r.getAttribute("aria-checked")]),
    ).toEqual([
      ["S9", "false"],
      ["M11", "true"],
      ["L15", "false"],
      ["XL22", "false"],
    ]);
    expect(within(size).getByRole("menuitem", { name: "Other…" })).toBeInTheDocument();
  });

  it("a size sets all of the text, remembered for the next shape", () => {
    load([BOX]);
    openOnText("b", "description");
    render(<NodeContextMenu />);
    const before = past();
    fireEvent.click(within(openSub("Size")).getByRole("menuitemradio", { name: /^S/ }));
    expect(data("b").textStyles).toEqual({ description: { size: "S" } });
    expect(past()).toBe(before + 1);
    expect(useDiagramStore.getState().textSizes).toEqual({ description: "S" });
    expect(ui().nodeMenu).toBeNull();
  });

  it("Other… turns into a px field in the list: Enter sets it, 8–96", () => {
    load([BOX]);
    openOnText("b", "description");
    render(<NodeContextMenu />);
    fireEvent.click(within(openSub("Size")).getByRole("menuitem", { name: "Other…" }));
    const field = screen.getByRole("textbox", { name: "Size in px" });
    expect(field).toHaveFocus();
    expect(field).toHaveValue("11");
    fireEvent.change(field, { target: { value: "140" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(data("b").textStyles).toEqual({ description: { size: 96 } });
    expect(ui().nodeMenu).toBeNull();
  });

  it("Other… with Enter on the size it opened with changes nothing — no undo step", () => {
    load([BOX]);
    openOnText("b", "description");
    render(<NodeContextMenu />);
    const before = useDiagramStore.getState().past.length;
    fireEvent.click(within(openSub("Size")).getByRole("menuitem", { name: "Other…" }));
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Size in px" }), { key: "Enter" });
    expect(data("b").textStyles).toBeUndefined();
    expect(useDiagramStore.getState().past.length).toBe(before);
    expect(useDiagramStore.getState().textSizes).toEqual({});
    expect(ui().nodeMenu).toBeNull();
  });

  it("a row's 11.5 opened in Other… and kept with Enter changes nothing either", () => {
    load([{ op: "add_node", node: { id: "c", label: "Order", shape: "class", x: 0, y: 0 } }]);
    act(() => useDiagramStore.getState().updateNodeData("c", { attributes: ["+ id"] }));
    openOnText("c", "attributes");
    render(<NodeContextMenu />);
    const before = useDiagramStore.getState().past.length;
    fireEvent.click(within(openSub("Size")).getByRole("menuitem", { name: "Other…" }));
    const field = screen.getByRole("textbox", { name: "Size in px" });
    expect(field).toHaveValue("11.5");
    fireEvent.keyDown(field, { key: "Enter" });
    expect(data("c").textStyles).toBeUndefined();
    expect(useDiagramStore.getState().past.length).toBe(before);
    expect(useDiagramStore.getState().textSizes).toEqual({});
  });

  it("Esc in the px field goes back to the list, the menu stays", () => {
    load([BOX]);
    openOnText("b", "description");
    render(<NodeContextMenu />);
    const size = openSub("Size");
    fireEvent.click(within(size).getByRole("menuitem", { name: "Other…" }));
    const field = screen.getByRole("textbox", { name: "Size in px" });
    fireEvent.change(field, { target: { value: "20" } });
    fireEvent.keyDown(field, { key: "Escape" });
    expect(screen.queryByRole("textbox", { name: "Size in px" })).toBeNull();
    expect(within(size).getByRole("menuitem", { name: "Other…" })).toBeInTheDocument();
    expect(ui().nodeMenu).not.toBeNull();
    expect(data("b").textStyles).toBeUndefined();
  });

  it("a row's menu styles its whole compartment", () => {
    load([
      { op: "add_node", node: { id: "c", label: "Order", shape: "class", x: 0, y: 0 } },
      { op: "update_node", id: "c", set: { attributes: ["+ id: UUID", "- total: Money"] } },
    ]);
    openOnText("c", "attributes", 1);
    render(<NodeContextMenu />);
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Italic" }));
    expect(data("c").textStyles).toEqual({ attributes: { italic: true } });
  });

  it("a badge and a stereotype keep Edit and Remove only — fixed tags take no styles", () => {
    load([
      BOX,
      { op: "add_node", node: { id: "c", label: "Order", shape: "class", x: 300, y: 0 } },
      { op: "update_node", id: "c", set: { stereotype: "entity" } },
    ]);
    openOnText("b", "badge");
    const view = render(<NodeContextMenu />);
    expect(menuItems(screen.getByRole("menu", { name: "Badge actions" }))).toEqual([
      "Edit badge",
      "Remove badge",
    ]);
    view.unmount();
    openOnText("c", "stereotype");
    render(<NodeContextMenu />);
    expect(screen.queryByRole("menuitem", { name: "Size" })).toBeNull();
    expect(screen.queryByRole("menuitemcheckbox", { name: "Bold" })).toBeNull();
  });
});

describe("a shape's menu: Text › for the names of every selected shape (#282)", () => {
  it("comes after the Add items, before the order", () => {
    load([BOX]);
    openOnShape("b");
    render(<NodeContextMenu />);
    const items = menuItems(screen.getByRole("menu", { name: "Shape actions" }));
    expect(items.slice(items.indexOf("Edit text"), items.indexOf("Bring to front") + 1)).toEqual([
      "Edit text",
      "Add description",
      "Add badge",
      "Text",
      "Bring to front",
    ]);
  });

  it("holds Size ›, Bold, Italic, Strikethrough, and styles every picked name in one undo step", () => {
    load([BOX, { op: "add_node", node: { id: "z", label: "Ledger", x: 300, y: 0 } }]);
    act(() =>
      useDiagramStore.setState((s) => ({ nodes: s.nodes.map((n) => ({ ...n, selected: true })) })),
    );
    openOnShape("b", false);
    render(<NodeContextMenu />);
    const text = openSub("Text");
    expect(menuItems(text)).toEqual(["Size", "Bold", "Italic", "Strikethrough"]);
    const before = past();
    fireEvent.click(within(text).getByRole("menuitemcheckbox", { name: "Bold" }));
    // the names, not the description
    expect(data("b").textStyles).toEqual({ label: { bold: true } });
    expect(data("z").textStyles).toEqual({ label: { bold: true } });
    expect(past()).toBe(before + 1);
  });

  it("a size from Text › sets every picked name and is remembered for names", () => {
    load([BOX, { op: "add_node", node: { id: "t", label: "Note", shape: "text", x: 300, y: 0 } }]);
    act(() =>
      useDiagramStore.setState((s) => ({ nodes: s.nodes.map((n) => ({ ...n, selected: true })) })),
    );
    openOnShape("b", false);
    render(<NodeContextMenu />);
    openSub("Text");
    const size = openSub("Size");
    // names of 12 and 13: a step's px differs between them, so none is shown
    expect(within(size).getByRole("menuitemradio", { name: "L" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    expect(within(size).getByRole("menuitemradio", { name: "M" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    fireEvent.click(within(size).getByRole("menuitemradio", { name: "L" }));
    expect(data("b").textStyles).toEqual({ label: { size: "L" } });
    expect(data("t").textStyles).toEqual({ label: { size: "L" } });
    expect(useDiagramStore.getState().textSizes).toEqual({ name: "L" });
  });

  it("an image has no name to style — no Text ›", () => {
    load([
      {
        op: "add_node",
        node: {
          id: "i",
          label: "alt",
          shape: "image",
          src: "data:image/png;base64,iVBORw0KGgo=",
          x: 0,
          y: 0,
        },
      },
    ]);
    openOnShape("i");
    render(<NodeContextMenu />);
    expect(screen.queryByRole("menuitem", { name: "Text" })).toBeNull();
  });
});

describe("a line's menu: Text › for its centre label (#282)", () => {
  const LINE: AgentOp[] = [
    { op: "add_node", node: { id: "a", label: "A", x: 0, y: 0 } },
    { op: "add_node", node: { id: "z", label: "Z", x: 300, y: 0 } },
    {
      op: "add_edge",
      edge: { id: "e", source: "a", target: "z", label: "retry", labelEnd: "N" },
    },
  ];
  const openEdge = () => act(() => ui().setEdgeMenu({ edgeId: "e", clientX: 0, clientY: 0 }));

  it("comes after Edit label and styles the centre label alone", () => {
    load(LINE);
    openEdge();
    render(<EdgeContextMenu />);
    const items = menuItems(screen.getByRole("menu", { name: "Edge actions" }));
    expect(items[items.indexOf("Edit label") + 1]).toBe("Text");
    const before = past();
    fireEvent.click(within(openSub("Text")).getByRole("menuitemcheckbox", { name: "Bold" }));
    expect(edgeData("e")?.textStyles).toEqual({ label: { bold: true } });
    expect(past()).toBe(before + 1);
    expect(ui().edgeMenu).toBeNull();
  });

  it("a size is the line label's, remembered for the next line", () => {
    load(LINE);
    openEdge();
    render(<EdgeContextMenu />);
    openSub("Text");
    fireEvent.click(within(openSub("Size")).getByRole("menuitemradio", { name: /^XL/ }));
    expect(edgeData("e")?.textStyles).toEqual({ label: { size: "XL" } });
    expect(useDiagramStore.getState().textSizes).toEqual({ lineLabel: "XL" });
  });

  it("a line without a centre label has no Text ›", () => {
    load([...LINE, { op: "update_edge", id: "e", set: { label: "" } }]);
    openEdge();
    render(<EdgeContextMenu />);
    expect(screen.queryByRole("menuitem", { name: "Text" })).toBeNull();
  });
});

describe("a submenu in a submenu (Text › Size ›)", () => {
  const frame = () => act(() => new Promise((r) => requestAnimationFrame(() => r(undefined))));

  it("each walks its own items with the arrows", async () => {
    load([BOX]);
    openOnShape("b");
    render(<NodeContextMenu />);
    fireEvent.keyDown(screen.getByRole("menuitem", { name: "Text" }), { key: "ArrowRight" });
    await frame();
    const size = screen.getByRole("menuitem", { name: "Size" });
    expect(size).toHaveFocus();
    // opened by the pointer meanwhile, Size's list is not walked from Text's
    fireEvent.mouseEnter(size.parentElement!);
    fireEvent.keyDown(size, { key: "ArrowDown" });
    expect(screen.getByRole("menuitemcheckbox", { name: "Bold" })).toHaveFocus();
  });

  it("stays open while its px field has the focus, the pointer gone", () => {
    vi.useFakeTimers();
    try {
      load([BOX]);
      openOnText("b", "description");
      render(<NodeContextMenu />);
      const trigger = screen.getByRole("menuitem", { name: "Size" });
      fireEvent.mouseEnter(trigger.parentElement!);
      fireEvent.click(
        within(screen.getByRole("menu", { name: "Size" })).getByRole("menuitem", {
          name: "Other…",
        }),
      );
      expect(screen.getByRole("textbox", { name: "Size in px" })).toHaveFocus();
      fireEvent.mouseLeave(trigger.parentElement!);
      act(() => vi.advanceTimersByTime(400));
      expect(screen.getByRole("textbox", { name: "Size in px" })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
