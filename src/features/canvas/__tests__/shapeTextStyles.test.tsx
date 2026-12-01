import { ReactFlowProvider } from "@xyflow/react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { TextSelection } from "prosemirror-state";
import { beforeEach, describe, expect, it } from "vitest";

import { makeDoc } from "../../../shared/lib/__tests__/testFixtures";
import { useDiagramStore } from "../../../shared/lib/store";
import type { AgentOp } from "../../../shared/lib/types";
import { useCanvasUiStore } from "../canvasUiStore";
import { applyEditorMarks } from "../editorMarks";
import { ShapeNode } from "../ShapeNode";
import { editorViewOf } from "../TextEditor";
import { typeText } from "./editorTestUtils";

const Live = ({ id }: { id: string }) => {
  const node = useDiagramStore((s) => s.nodes.find((n) => n.id === id));
  if (!node) return null;
  return (
    <ShapeNode
      id={id}
      type="shape"
      data={node.data}
      selected
      dragging={false}
      zIndex={0}
      isConnectable
      positionAbsoluteX={node.position.x}
      positionAbsoluteY={node.position.y}
      width={node.width}
      height={node.height}
      deletable
      draggable
      selectable
    />
  );
};

const setup = (ops: AgentOp[], id: string) => {
  act(() => {
    useDiagramStore.getState().loadDoc(makeDoc([], []), null);
    useDiagramStore.getState().applyOps(ops);
  });
  return render(
    <ReactFlowProvider>
      <Live id={id} />
    </ReactFlowProvider>,
  ).container;
};

const data = (id: string) => useDiagramStore.getState().nodes.find((n) => n.id === id)!.data;
const editor = (name: string) => screen.getByRole("textbox", { name });
const selectIn = (name: string, from: number, to: number) => {
  const view = editorViewOf(editor(name))!;
  act(() =>
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, from, to))),
  );
  return view;
};

describe("styles typed in a shape's texts (#282)", () => {
  beforeEach(() => act(() => useCanvasUiStore.getState().setNodeTextEdit(null)));

  it("a word made bold in the name is kept with it — one undo step", () => {
    setup([{ op: "add_node", node: { id: "p", label: "Payments api", x: 0, y: 0 } }], "p");
    act(() => useCanvasUiStore.getState().setNodeTextEdit({ nodeId: "p", part: "label" }));
    const before = useDiagramStore.getState().past.length;
    const view = selectIn("Label", 10, 13);
    act(() => applyEditorMarks(view, { bold: true }, 12));
    fireEvent.keyDown(editor("Label"), { key: "Enter" });
    expect(data("p").label).toBe("Payments api");
    expect(data("p").textStyles?.label).toEqual({ spans: [{ from: 9, to: 12, bold: true }] });
    expect(useDiagramStore.getState().past.length).toBe(before + 1);
  });

  it("the name opens with its style and keeps it when retyped around it", () => {
    setup(
      [
        {
          op: "add_node",
          node: { id: "p", label: "Pay", x: 0, y: 0, textStyles: { label: { size: "XL" } } },
        },
      ],
      "p",
    );
    act(() => useCanvasUiStore.getState().setNodeTextEdit({ nodeId: "p", part: "label" }));
    expect(editor("Label").querySelector('span[style*="font-size: 24px"]')).not.toBeNull();
    fireEvent.keyDown(editor("Label"), { key: "Enter" });
    expect(data("p").textStyles?.label).toEqual({ size: "XL" });
  });

  it("a new description opens at the size last given to descriptions — and keeps it as typed", () => {
    setup([{ op: "add_node", node: { id: "p", label: "Pay", x: 0, y: 0, height: 80 } }], "p");
    act(() => useDiagramStore.getState().applyTextStyles([], { description: "L" }));
    act(() =>
      useCanvasUiStore
        .getState()
        .setNodeTextEdit({ nodeId: "p", part: "description", adding: true }),
    );
    const view = editorViewOf(editor("Description"))!;
    // typed at the caret, as keys would — the letters take the text's whole marks
    act(() => view.dispatch(view.state.tr.insertText("Charges")));
    fireEvent.keyDown(editor("Description"), { key: "Enter" });
    expect(data("p").description).toBe("Charges");
    expect(data("p").textStyles?.description).toEqual({ size: "L" });
  });

  it("a new shape's empty name at the remembered size keeps it once typed", () => {
    setup(
      [
        {
          op: "add_node",
          node: { id: "n", label: "", x: 0, y: 0, textStyles: { label: { size: "L" } } },
        },
      ],
      "n",
    );
    act(() => useCanvasUiStore.getState().setNodeTextEdit({ nodeId: "n", part: "label" }));
    const view = editorViewOf(editor("Label"))!;
    act(() => view.dispatch(view.state.tr.insertText("Order")));
    fireEvent.keyDown(editor("Label"), { key: "Enter" });
    expect(data("n").label).toBe("Order");
    expect(data("n").textStyles?.label).toEqual({ size: "L" });
  });

  it("a row added to a bold L field is bold L too", () => {
    setup([{ op: "add_node", node: { id: "c", label: "Order", shape: "class", x: 0, y: 0 } }], "c");
    act(() =>
      useDiagramStore.getState().updateNodeData("c", {
        attributes: ["+ id"],
        textStyles: { attributes: { bold: true, size: "L" } },
      }),
    );
    act(() =>
      useCanvasUiStore
        .getState()
        .setNodeTextEdit({ nodeId: "c", part: "attributes", adding: true }),
    );
    const view = editorViewOf(editor("Attributes"))!;
    act(() => view.dispatch(view.state.tr.insertText("+ total")));
    fireEvent.keyDown(editor("Attributes"), { key: "Enter" });
    expect(data("c").attributes).toEqual(["+ id", "+ total"]);
    expect(data("c").textStyles?.attributes).toEqual({ bold: true, size: "L" });
  });

  it("rows: a blank row dropped on keeping, the bold word after it stays on its word", () => {
    setup(
      [
        {
          op: "add_node",
          node: { id: "c", label: "Order", shape: "class", x: 0, y: 0 },
        },
        { op: "update_node", id: "c", set: {} },
      ],
      "c",
    );
    act(() => useDiagramStore.getState().updateNodeData("c", { attributes: ["+ id", "+ total"] }));
    act(() =>
      useCanvasUiStore
        .getState()
        .setNodeTextEdit({ nodeId: "c", part: "attributes", adding: true }),
    );
    typeText(editor("Attributes"), "+ id\n\n+ total");
    // "total" in the third line: block positions 1+4+1 (line 1), +1 (empty line 2), then "+ " → 11..16
    const view = selectIn("Attributes", 11, 16);
    act(() => applyEditorMarks(view, { bold: true }, 11.5));
    fireEvent.keyDown(editor("Attributes"), { key: "Enter" });
    expect(data("c").attributes).toEqual(["+ id", "+ total"]);
    expect(data("c").textStyles?.attributes).toEqual({ spans: [{ from: 7, to: 12, bold: true }] });
  });

  it("a row with a big word draws its editor line taller, on the card's row", () => {
    setup([{ op: "add_node", node: { id: "c", label: "Order", shape: "class", x: 0, y: 0 } }], "c");
    act(() => useDiagramStore.getState().updateNodeData("c", { attributes: ["+ id", "+ total"] }));
    act(() => useCanvasUiStore.getState().setNodeTextEdit({ nodeId: "c", part: "attributes" }));
    const view = selectIn("Attributes", 1, 5);
    act(() => applyEditorMarks(view, { size: "XL" }, 11.5));
    const lines = [...editor("Attributes").children] as HTMLElement[];
    const h = (el: HTMLElement | undefined) => Number.parseFloat(el?.style.height ?? "0");
    expect(h(lines[0])).toBeGreaterThan(h(lines[1]));
  });
});
