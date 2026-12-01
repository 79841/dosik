import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { useDiagramStore } from "../../../shared/lib/store";
import type { AgentOp } from "../../../shared/lib/types";
import { EditBar } from "../EditBar";

/** loads `ops`, picks the shapes and lines named, shows the bar and opens Text */
const openText = (ops: AgentOp[], picked: string[]) => {
  act(() => {
    useDiagramStore.getState().loadDoc({ version: 1, title: "T", nodes: [], edges: [] }, null);
    useDiagramStore.getState().applyOps(ops);
    useDiagramStore.setState((s) => ({
      nodes: s.nodes.map((n) => ({ ...n, selected: picked.includes(n.id) })),
      edges: s.edges.map((e) => ({ ...e, selected: picked.includes(e.id) })),
    }));
  });
  render(<EditBar />);
  fireEvent.click(screen.getByRole("button", { name: "Text" }));
  return screen.getByRole("dialog", { name: "Text" });
};

const row = (name: string) => screen.getByRole("group", { name });
const rowNames = (dialog: HTMLElement) =>
  within(dialog)
    .getAllByRole("group")
    .map((g) => g.getAttribute("aria-label"))
    .filter((n) => n && !n.endsWith(" size"));
const step = (rowName: string, s: string) =>
  within(row(`${rowName} size`)).getByRole("button", { name: s });
const lit = (rowName: string) =>
  within(row(`${rowName} size`))
    .getAllByRole("button")
    .filter((b) => b.getAttribute("aria-pressed") === "true")
    .map((b) => b.textContent);
const px = (rowName: string) =>
  within(row(rowName)).getByRole("textbox", { name: `${rowName} size in px` }) as HTMLInputElement;
const mark = (rowName: string, m: "Bold" | "Italic" | "Strikethrough") =>
  within(row(rowName)).getByRole("button", { name: m });

const styles = (id: string) =>
  useDiagramStore.getState().nodes.find((n) => n.id === id)?.data.textStyles;
const past = () => useDiagramStore.getState().past.length;

const BOX: AgentOp = {
  op: "add_node",
  node: { id: "b", label: "Payments", description: "Charges", badge: "beta", x: 0, y: 0 },
};

beforeEach(() => {
  act(() => document.body.replaceChildren());
});

describe("the Text popover — a row per text (#282, EditBar-Shared 2–8)", () => {
  it("a box: Name and Description, no row for its badge; A− A+ in the title", () => {
    const dialog = openText([BOX], ["b"]);
    expect(rowNames(dialog)).toEqual(["Name", "Description"]);
    expect(lit("Name")).toEqual(["M"]);
    expect(px("Name").value).toBe("12");
    expect(px("Description").value).toBe("11");
    expect(mark("Name", "Bold")).toHaveAttribute("aria-pressed", "false");
    expect(within(dialog).getByRole("button", { name: "Smaller, every text" })).toHaveTextContent(
      "A−",
    );
    expect(within(dialog).getByRole("button", { name: "Larger, every text" })).toHaveTextContent(
      "A+",
    );
  });

  it("a shape with its name alone has one row", () => {
    const dialog = openText(
      [{ op: "add_node", node: { id: "t", label: "Note", shape: "text", x: 0, y: 0 } }],
      ["t"],
    );
    expect(rowNames(dialog)).toEqual(["Name"]);
    expect(px("Name").value).toBe("13");
  });

  it("a class: Name, Attributes, Methods; an entity: Name, Fields", () => {
    const dialog = openText(
      [
        { op: "add_node", node: { id: "c", label: "Order", shape: "class", x: 0, y: 0 } },
        {
          op: "update_node",
          id: "c",
          set: { stereotype: "entity", attributes: ["+ id: UUID"], methods: ["+ pay()"] },
        },
      ],
      ["c"],
    );
    expect(rowNames(dialog)).toEqual(["Name", "Attributes", "Methods"]);
    expect(px("Attributes").value).toBe("11.5");
    act(() => document.body.replaceChildren());
    const entity = openText(
      [
        {
          op: "add_node",
          node: { id: "e", label: "orders", shape: "entity", columns: ["id uuid PK"], x: 0, y: 0 },
        },
      ],
      ["e"],
    );
    expect(rowNames(entity)).toEqual(["Name", "Fields"]);
  });

  it("several shapes: a row per kind with how many; mixed values light no step and read —", () => {
    const dialog = openText(
      [
        BOX,
        { op: "add_node", node: { id: "l", label: "Ledger", description: "Keeps", x: 200, y: 0 } },
        { op: "add_node", node: { id: "n", label: "Notify", x: 400, y: 0 } },
        { op: "update_node", id: "l", set: { textStyles: { label: { size: "L" } } } },
      ],
      ["b", "l", "n"],
    );
    expect(rowNames(dialog)).toEqual(["Names", "Descriptions"]);
    expect(row("Names")).toHaveTextContent("· 3");
    expect(row("Descriptions")).toHaveTextContent("· 2");
    expect(lit("Names")).toEqual([]);
    expect(px("Names").value).toBe("");
    expect(px("Names")).toHaveAttribute("placeholder", "—");
    expect(lit("Descriptions")).toEqual(["M"]);
  });

  it("shapes and a line: the line's labels are a row too", () => {
    const dialog = openText(
      [
        BOX,
        { op: "add_node", node: { id: "z", label: "Ledger", x: 300, y: 0 } },
        { op: "add_edge", edge: { id: "e", source: "b", target: "z", label: "pays" } },
      ],
      ["b", "e"],
    );
    // one of a kind reads singular, with its count
    expect(rowNames(dialog)).toEqual(["Name", "Description", "Line labels"]);
  });
});

describe("the Text popover's presses — each one undo step", () => {
  it("a step sets that text whole, remembered for the next shape", () => {
    openText([BOX], ["b"]);
    const before = past();
    fireEvent.click(step("Description", "L"));
    expect(styles("b")).toEqual({ description: { size: "L" } });
    expect(past()).toBe(before + 1);
    expect(lit("Description")).toEqual(["L"]);
    expect(px("Description").value).toBe("15");
    expect(useDiagramStore.getState().textSizes).toEqual({ description: "L" });
  });

  it("B I S toggle the whole text and light while it has them", () => {
    openText([BOX], ["b"]);
    const before = past();
    fireEvent.click(mark("Name", "Bold"));
    expect(styles("b")).toEqual({ label: { bold: true } });
    expect(mark("Name", "Bold")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(mark("Name", "Strikethrough"));
    fireEvent.click(mark("Name", "Bold"));
    expect(styles("b")).toEqual({ label: { strike: true } });
    expect(past()).toBe(before + 3);
  });

  it("a press on a row of several sets every one of them", () => {
    openText(
      [BOX, { op: "add_node", node: { id: "z", label: "Ledger", x: 300, y: 0 } }],
      ["b", "z"],
    );
    const before = past();
    fireEvent.click(step("Names", "XL"));
    expect(styles("b")).toEqual({ label: { size: "XL" } });
    expect(styles("z")).toEqual({ label: { size: "XL" } });
    expect(past()).toBe(before + 1);
  });

  it("A+ steps every text one from its own, A− back; at XL A+ does nothing", () => {
    openText([BOX], ["b"]);
    const before = past();
    fireEvent.click(screen.getByRole("button", { name: "Larger, every text" }));
    expect(styles("b")).toEqual({ label: { size: "L" }, description: { size: "L" } });
    expect(past()).toBe(before + 1);
    expect(px("Name").value).toBe("16");
    expect(px("Description").value).toBe("15");
    fireEvent.click(screen.getByRole("button", { name: "Larger, every text" }));
    fireEvent.click(screen.getByRole("button", { name: "Larger, every text" }));
    expect(styles("b")).toEqual({ label: { size: "XL" }, description: { size: "XL" } });
    expect(past()).toBe(before + 2);
    fireEvent.click(screen.getByRole("button", { name: "Smaller, every text" }));
    expect(styles("b")).toEqual({ label: { size: "L" }, description: { size: "L" } });
  });
});

describe("the px field (#282 scenario 34)", () => {
  it("applies as it is typed with no undo step; Enter keeps it as one", () => {
    openText([BOX], ["b"]);
    const before = past();
    const field = px("Name");
    act(() => field.focus());
    fireEvent.change(field, { target: { value: "14" } });
    expect(styles("b")).toEqual({ label: { size: 14 } });
    expect(past()).toBe(before);
    fireEvent.keyDown(field, { key: "Enter" });
    expect(styles("b")).toEqual({ label: { size: 14 } });
    expect(past()).toBe(before + 1);
    // a size between the steps lights none
    expect(lit("Name")).toEqual([]);
    expect(px("Name").value).toBe("14");
    expect(useDiagramStore.getState().textSizes).toEqual({ name: 14 });
    // the one step undoes all of the typing
    act(() => useDiagramStore.getState().undo());
    expect(styles("b")).toBeUndefined();
  });

  it("leaving the field keeps it too", () => {
    openText([BOX], ["b"]);
    const field = px("Description");
    act(() => field.focus());
    fireEvent.change(field, { target: { value: "20" } });
    act(() => field.blur());
    expect(styles("b")).toEqual({ description: { size: 20 } });
  });

  it("Esc goes back to what it was, leaves no step and keeps the popover open", () => {
    openText([BOX], ["b"]);
    const before = past();
    const field = px("Name");
    act(() => field.focus());
    fireEvent.change(field, { target: { value: "30" } });
    fireEvent.keyDown(field, { key: "Escape" });
    expect(styles("b")).toBeUndefined();
    expect(px("Name").value).toBe("12");
    expect(screen.getByRole("dialog", { name: "Text" })).toBeInTheDocument();
    act(() => field.blur());
    expect(styles("b")).toBeUndefined();
    expect(past()).toBe(before);
  });

  it("takes 8 to 96: past the ends is brought inside when kept", () => {
    openText([BOX], ["b"]);
    const field = px("Name");
    act(() => field.focus());
    fireEvent.change(field, { target: { value: "200" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(styles("b")).toEqual({ label: { size: 96 } });
    act(() => field.focus());
    fireEvent.change(field, { target: { value: "3" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(styles("b")).toEqual({ label: { size: 8 } });
  });

  it("the px a text already has leaves it as it is — no step", () => {
    openText([BOX], ["b"]);
    const before = past();
    const field = px("Name");
    act(() => field.focus());
    fireEvent.change(field, { target: { value: "12" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(styles("b")).toBeUndefined();
    expect(lit("Name")).toEqual(["M"]);
    expect(past()).toBe(before);
  });

  it("emptied, it keeps nothing", () => {
    openText([BOX], ["b"]);
    const before = past();
    const field = px("Name");
    act(() => field.focus());
    fireEvent.change(field, { target: { value: "" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(styles("b")).toBeUndefined();
    expect(past()).toBe(before);
  });

  it("gone mid-typing (the selection went), the size typed is kept as one step", () => {
    openText([BOX], ["b"]);
    const before = past();
    const field = px("Name");
    act(() => field.focus());
    fireEvent.change(field, { target: { value: "22" } });
    act(() =>
      useDiagramStore.setState((s) => ({
        nodes: s.nodes.map((n) => ({ ...n, selected: false })),
      })),
    );
    expect(screen.queryByRole("dialog", { name: "Text" })).toBeNull();
    expect(styles("b")).toEqual({ label: { size: 22 } });
    expect(past()).toBe(before + 1);
  });

  it("on a mixed row, a typed size sets them all", () => {
    openText(
      [
        BOX,
        { op: "add_node", node: { id: "z", label: "Ledger", x: 300, y: 0 } },
        { op: "update_node", id: "z", set: { textStyles: { label: { size: "L" } } } },
      ],
      ["b", "z"],
    );
    const field = px("Names");
    act(() => field.focus());
    fireEvent.change(field, { target: { value: "18" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(styles("b")).toEqual({ label: { size: 18 } });
    expect(styles("z")).toEqual({ label: { size: 18 } });
  });
});
