import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { makeDoc, makeNode } from "../../../shared/lib/__tests__/testFixtures";
import { useDiagramStore } from "../../../shared/lib/store";
import type { DiagramNode, ShapeNodeData } from "../../../shared/lib/types";
import { EditBar } from "../EditBar";

const node = (id: string, data: Partial<ShapeNodeData> = {}, x = 0): DiagramNode => {
  const n = makeNode({ id, x, shape: data.shape });
  return { ...n, data: { ...n.data, ...data }, selected: true };
};

const show = (nodes: DiagramNode[]) => {
  act(() => {
    useDiagramStore.getState().loadDoc(makeDoc(nodes, []), null);
    useDiagramStore.setState((s) => ({ nodes: s.nodes.map((n) => ({ ...n, selected: true })) }));
  });
  render(<EditBar />);
};

const arrange = () => {
  fireEvent.click(screen.getByRole("button", { name: "Arrange" }));
  return screen.getByRole("dialog", { name: "Arrange" });
};

describe("Arrange — Group and Ungroup (#281)", () => {
  it("one shape: both there, both off; the shortcut is not part of the name", () => {
    show([node("a")]);
    const dialog = arrange();
    expect(within(dialog).getByRole("button", { name: "Group" })).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: "Ungroup" })).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: "Group" })).toHaveAttribute(
      "aria-keyshortcuts",
    );
  });

  it("two loose shapes group; grouped, they ungroup — the popover stays open", () => {
    show([node("a"), node("b", {}, 300)]);
    const dialog = arrange();
    expect(within(dialog).getByRole("button", { name: "Ungroup" })).toBeDisabled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Group" }));
    const groups = useDiagramStore.getState().nodes.map((n) => n.data.groupId);
    expect(groups[0]).toBeTruthy();
    expect(groups[1]).toBe(groups[0]);
    const open = screen.getByRole("dialog", { name: "Arrange" });
    expect(within(open).getByRole("button", { name: "Ungroup" })).toBeEnabled();
    fireEvent.click(within(open).getByRole("button", { name: "Ungroup" }));
    expect(useDiagramStore.getState().nodes.every((n) => !n.data.groupId)).toBe(true);
  });
});

describe("a popover closed with Esc gives the focus back to its button (#281)", () => {
  it("Esc on the button itself — the focus stays on it, never falls to the page", () => {
    show([node("a")]);
    const button = screen.getByRole("button", { name: "Arrange" });
    button.focus();
    fireEvent.click(button);
    expect(screen.getByRole("dialog", { name: "Arrange" })).toBeInTheDocument();
    fireEvent.keyDown(button, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Arrange" })).toBeNull();
    expect(button).toHaveFocus();
  });
});

describe("Esc with the focus on another bar button (#281)", () => {
  it("closes the popover and leaves the focus on that button", () => {
    show([node("a")]);
    fireEvent.click(screen.getByRole("button", { name: "Color" }));
    const other = screen.getByRole("button", { name: "Arrange" });
    other.focus();
    fireEvent.keyDown(other, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Color" })).toBeNull();
    expect(other).toHaveFocus();
  });
});

describe("the Color button (#281)", () => {
  it("shapes of different colours: a grey dot, no colour named", () => {
    show([node("a", { color: "amber" }), node("b", { color: "blue" }, 300)]);
    const button = screen.getByRole("button", { name: "Color" });
    expect(button.querySelector("[data-mixed]")).not.toBeNull();
  });

  it("one colour: its dot", () => {
    show([node("a", { color: "amber" }), node("b", { color: "amber" }, 300)]);
    expect(screen.getByRole("button", { name: "Color" }).querySelector("[data-mixed]")).toBeNull();
  });
});
