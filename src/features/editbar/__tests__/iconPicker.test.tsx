import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { makeDoc, makeNode } from "../../../shared/lib/__tests__/testFixtures";
import { ICON_IDS, ICON_LABELS } from "../../../shared/lib/iconIds";
import { useDiagramStore } from "../../../shared/lib/store";
import type { ShapeNodeData } from "../../../shared/lib/types";
import { EditBar } from "../EditBar";

const show = (data: Partial<ShapeNodeData>) => {
  const n = makeNode({ id: "a", shape: data.shape });
  act(() => {
    useDiagramStore.getState().loadDoc(makeDoc([{ ...n, data: { ...n.data, ...data } }], []), null);
    useDiagramStore.setState((s) => ({ nodes: s.nodes.map((x) => ({ ...x, selected: true })) }));
  });
  render(<EditBar />);
  fireEvent.click(screen.getByRole("button", { name: "Icon" }));
  return screen.getByRole("dialog", { name: "Icon" });
};

const search = () => screen.getByRole("searchbox", { name: "Search icons" });
const cells = () => within(screen.getByRole("group", { name: "Icons" })).getAllByRole("button");
const iconOf = () => useDiagramStore.getState().nodes[0]?.data.icon;

describe("the icon picker (#281)", () => {
  it("opens with the search field focused and every icon in seven columns, the one in use marked", () => {
    show({ shape: "rect", icon: "server" });
    expect(search()).toHaveFocus();
    expect(screen.getByRole("group", { name: "Icons" })).toHaveClass("grid-cols-7");
    expect(cells()).toHaveLength(ICON_IDS.length);
    expect(screen.getByRole("button", { name: "Server" })).toHaveAttribute("aria-pressed", "true");
  });

  it("has no None cell — Remove sits in the title row, only when the shape has an icon", () => {
    const dialog = show({ shape: "rect", icon: "server" });
    expect(within(dialog).queryByRole("button", { name: "None" })).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }));
    expect(iconOf()).toBeFalsy();
    expect(
      within(screen.getByRole("dialog", { name: "Icon" })).queryByRole("button", {
        name: "Remove",
      }),
    ).toBeNull();
  });

  it("Remove from the keyboard hands the focus to the search field — not to the page", () => {
    const dialog = show({ shape: "rect", icon: "server" });
    const remove = within(dialog).getByRole("button", { name: "Remove" });
    remove.focus();
    fireEvent.click(remove);
    expect(search()).toHaveFocus();
  });

  it("a shape without an icon: no Remove, nothing marked; a pick sets it", () => {
    const dialog = show({ shape: "rect" });
    expect(within(dialog).queryByRole("button", { name: "Remove" })).toBeNull();
    expect(cells().some((c) => c.getAttribute("aria-pressed") === "true")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Database" }));
    expect(iconOf()).toBe("database");
  });

  it("an icon shape is its glyph: no Remove", () => {
    const dialog = show({ shape: "icon", icon: "server" });
    expect(within(dialog).queryByRole("button", { name: "Remove" })).toBeNull();
  });

  it("a word keeps the matching icons only, icons alone, none marked", () => {
    show({ shape: "rect", icon: "server" });
    fireEvent.change(search(), { target: { value: "ser" } });
    const names = cells().map((c) => c.getAttribute("aria-label") ?? "");
    expect(names.length).toBeGreaterThan(0);
    expect(names.length).toBeLessThan(ICON_IDS.length);
    for (const name of names) expect(name.toLowerCase()).toContain("ser");
    expect(cells().some((c) => c.getAttribute("aria-pressed") === "true")).toBe(false);
    for (const c of cells()) expect(c.textContent?.trim()).toBe("");
  });

  it("a name shows on hover only", () => {
    const dialog = show({ shape: "rect" });
    const users = screen.getByRole("button", { name: ICON_LABELS.users });
    expect(within(dialog).queryByRole("tooltip")).toBeNull();
    fireEvent.mouseEnter(users);
    expect(within(dialog).getByRole("tooltip")).toHaveTextContent(ICON_LABELS.users);
    fireEvent.mouseLeave(users);
    expect(within(dialog).queryByRole("tooltip")).toBeNull();
  });

  it("nothing found: an empty state with Clear search", () => {
    show({ shape: "rect" });
    fireEvent.change(search(), { target: { value: "zebra" } });
    expect(screen.queryByRole("group", { name: "Icons" })).toBeNull();
    expect(screen.getByText("No icons match “zebra”")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(search()).toHaveValue("");
    expect(cells()).toHaveLength(ICON_IDS.length);
  });

  it("Esc clears the word first, a second Esc closes the picker", () => {
    show({ shape: "rect" });
    fireEvent.change(search(), { target: { value: "ser" } });
    fireEvent.keyDown(search(), { key: "Escape" });
    expect(search()).toHaveValue("");
    expect(screen.getByRole("dialog", { name: "Icon" })).toBeInTheDocument();
    fireEvent.keyDown(search(), { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Icon" })).toBeNull();
    // the focus goes back to the Icon button — not to the page, where Backspace would delete the shape
    expect(screen.getByRole("button", { name: "Icon" })).toHaveFocus();
  });

  it("↓ goes into the grid, arrows move, ↑ from the first row goes back to the field", () => {
    show({ shape: "rect" });
    fireEvent.keyDown(search(), { key: "ArrowDown" });
    expect(cells()[0]).toHaveFocus();
    fireEvent.keyDown(cells()[0]!, { key: "ArrowRight" });
    expect(cells()[1]).toHaveFocus();
    fireEvent.keyDown(cells()[1]!, { key: "ArrowDown" });
    expect(cells()[8]).toHaveFocus();
    fireEvent.keyDown(cells()[8]!, { key: "ArrowUp" });
    expect(cells()[1]).toHaveFocus();
    fireEvent.keyDown(cells()[1]!, { key: "ArrowUp" });
    expect(search()).toHaveFocus();
  });

  it("Esc in the grid with a word clears it and goes back to the field — the picker stays", () => {
    show({ shape: "rect" });
    fireEvent.change(search(), { target: { value: "ser" } });
    fireEvent.keyDown(search(), { key: "ArrowDown" });
    fireEvent.keyDown(cells()[0]!, { key: "Escape" });
    expect(search()).toHaveValue("");
    expect(search()).toHaveFocus();
    expect(screen.getByRole("dialog", { name: "Icon" })).toBeInTheDocument();
  });

  it("the search field hides the webview's own clear button", () => {
    show({ shape: "rect" });
    expect(search().className).toContain("[&::-webkit-search-cancel-button]:hidden");
  });

  it("a click away keeps the focus where it went — not back on the Icon button", () => {
    show({ shape: "rect" });
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("dialog", { name: "Icon" })).toBeNull();
    expect(screen.getByRole("button", { name: "Icon" })).not.toHaveFocus();
  });
});
