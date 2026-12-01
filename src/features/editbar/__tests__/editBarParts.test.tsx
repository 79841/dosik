import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { makeDoc, makeNode } from "../../../shared/lib/__tests__/testFixtures";
import { useDiagramStore } from "../../../shared/lib/store";
import type { DiagramNode, ShapeNodeData } from "../../../shared/lib/types";
import { useCanvasUiStore } from "../../canvas/canvasUiStore";
import { EditBar } from "../EditBar";

const node = (data: Partial<ShapeNodeData>): DiagramNode => {
  const n = makeNode({ id: "a", shape: data.shape, height: 200 });
  return { ...n, data: { ...n.data, ...data }, selected: true };
};

const show = (data: Partial<ShapeNodeData>) => {
  act(() => {
    useDiagramStore.getState().loadDoc(makeDoc([node(data)], []), null);
    useDiagramStore.setState((s) => ({ nodes: s.nodes.map((n) => ({ ...n, selected: true })) }));
  });
  render(<EditBar />);
};

const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const editing = () => useCanvasUiStore.getState().nodeTextEdit;

describe("the edit bar's part buttons open the text on the shape (#281)", () => {
  beforeEach(() => {
    act(() => useCanvasUiStore.getState().setNodeTextEdit(null));
  });

  it("Add description opens a new, empty description", () => {
    show({ shape: "rect" });
    press("Add description");
    expect(editing()).toEqual({ nodeId: "a", part: "description", adding: true });
  });

  it("Edit description opens the one there — never removes it", () => {
    show({ shape: "rect", description: "Charges cards" });
    press("Edit description");
    expect(editing()).toEqual({ nodeId: "a", part: "description" });
    expect(useDiagramStore.getState().nodes[0]?.data.description).toBe("Charges cards");
  });

  it("Add badge / Edit badge — a frame's badge too", () => {
    show({ shape: "rect" });
    press("Add badge");
    expect(editing()).toEqual({ nodeId: "a", part: "badge", adding: true });
    act(() => document.body.replaceChildren());
    show({ shape: "frame", badge: "2" });
    press("Edit badge");
    expect(editing()).toEqual({ nodeId: "a", part: "badge" });
  });

  it("a class: Add stereotype, Add attribute, Add method", () => {
    show({ shape: "class", attributes: ["+ id: UUID"] });
    press("Add stereotype");
    expect(editing()).toEqual({ nodeId: "a", part: "stereotype", adding: true });
    press("Add attribute");
    expect(editing()).toEqual({ nodeId: "a", part: "attributes", adding: true });
    press("Add method");
    expect(editing()).toEqual({ nodeId: "a", part: "methods", adding: true });
  });

  it("a class with a stereotype: Edit stereotype", () => {
    show({ shape: "class", stereotype: "entity" });
    press("Edit stereotype");
    expect(editing()).toEqual({ nodeId: "a", part: "stereotype" });
  });

  it("an entity: Add field opens its fields with a new last line", () => {
    show({ shape: "entity", columns: ["id uuid PK"] });
    press("Add field");
    expect(editing()).toEqual({ nodeId: "a", part: "columns", adding: true });
  });

  it("a part button closes the popover that was open", () => {
    show({ shape: "rect" });
    press("Arrange");
    expect(screen.getByRole("dialog", { name: "Arrange" })).toBeInTheDocument();
    press("Add description");
    expect(screen.queryByRole("dialog", { name: "Arrange" })).toBeNull();
  });
});

describe("Add activation (#281)", () => {
  it("adds a bar at the next free stretch of the line", () => {
    show({ shape: "lifeline" });
    press("Add activation");
    expect(useDiagramStore.getState().nodes[0]?.data.activations).toHaveLength(1);
    press("Add activation");
    expect(useDiagramStore.getState().nodes[0]?.data.activations).toHaveLength(2);
  });

  it("is off when the line has no room left, and says why", () => {
    act(() => {
      const n = node({ shape: "lifeline", activations: [{ y0: 48, y1: 196 }] });
      useDiagramStore.getState().loadDoc(makeDoc([{ ...n, height: 200 }], []), null);
      useDiagramStore.setState((s) => ({ nodes: s.nodes.map((x) => ({ ...x, selected: true })) }));
    });
    render(<EditBar />);
    expect(screen.getByRole("button", { name: /Add activation/ })).toBeDisabled();
    expect(
      screen.getByRole("button", { name: /no room left on this lifeline/i }),
    ).toBeInTheDocument();
  });
});

describe("a double-click on a box's icon (#281)", () => {
  it("opens the Icon picker, as the Icon button does", () => {
    show({ shape: "rect", icon: "server" });
    act(() => useCanvasUiStore.getState().setEditBarRequest("icon"));
    expect(screen.getByRole("dialog", { name: "Icon" })).toBeInTheDocument();
    expect(useCanvasUiStore.getState().editBarRequest).toBeNull();
  });

  it("is dropped when the selection takes no icon", () => {
    show({ shape: "class" });
    act(() => useCanvasUiStore.getState().setEditBarRequest("icon"));
    expect(screen.queryByRole("dialog", { name: "Icon" })).toBeNull();
    expect(useCanvasUiStore.getState().editBarRequest).toBeNull();
  });
});
