import { act, fireEvent, render, screen } from "@testing-library/react";
import { Position, ReactFlowProvider } from "@xyflow/react";
import { TextSelection } from "prosemirror-state";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { makeDoc, makeEdge, makeNode } from "../../../shared/lib/__tests__/testFixtures";
import { useDiagramStore } from "../../../shared/lib/store";
import { useActiveTextEditor } from "../activeTextEditor";
import { useCanvasUiStore } from "../canvasUiStore";
import { applyEditorMarks } from "../editorMarks";
import { LabeledEdge } from "../LabeledEdge";
import { editorViewOf } from "../TextEditor";

vi.mock("@xyflow/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@xyflow/react")>();
  return {
    ...actual,
    EdgeLabelRenderer: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
    ViewportPortal: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  };
});

const label = () => useDiagramStore.getState().edges[0]?.data;

const open = () => {
  const edge = useDiagramStore.getState().edges[0]!;
  render(
    <ReactFlowProvider>
      <svg aria-label="canvas">
        <LabeledEdge
          id="e"
          source="a"
          target="b"
          sourceX={160}
          sourceY={28}
          targetX={400}
          targetY={28}
          sourcePosition={Position.Right}
          targetPosition={Position.Left}
          sourceHandleId={edge.sourceHandle}
          targetHandleId={edge.targetHandle}
          data={edge.data}
        />
      </svg>
    </ReactFlowProvider>,
  );
  act(() => useCanvasUiStore.getState().setEdgeLabelEdit({ edgeId: "e", which: "center" }));
  const field = screen.getByRole("textbox", { name: "Line label" });
  return { field, view: editorViewOf(field)! };
};

describe("a line's label takes styles in the shapes' editor (#282)", () => {
  beforeEach(() => {
    act(() => {
      useDiagramStore.getState().loadDoc(
        makeDoc(
          [makeNode({ id: "a", x: 0, y: 0 }), makeNode({ id: "b", x: 400, y: 0 })],
          [
            {
              ...makeEdge({ id: "e", source: "a", target: "b", label: "writes to" }),
              sourceHandle: "right",
              targetHandle: "left",
            },
          ],
        ),
        null,
      );
      useCanvasUiStore.getState().setEdgeLabelEdit(null);
    });
  });

  it("is the active text — the text bar floats over it", () => {
    const { view } = open();
    expect(useActiveTextEditor.getState().editor?.view).toBe(view);
    expect(useActiveTextEditor.getState().editor?.m).toBe(11);
  });

  it("a word made bold is kept with the label on Enter — one undo step", () => {
    const { field, view } = open();
    const before = useDiagramStore.getState().past.length;
    act(() => {
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1, 7)));
      applyEditorMarks(view, { bold: true }, 11);
    });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(label()?.label).toBe("writes to");
    expect(label()?.textStyles?.label).toEqual({ spans: [{ from: 0, to: 6, bold: true }] });
    expect(useDiagramStore.getState().past.length).toBe(before + 1);
    expect(useCanvasUiStore.getState().edgeLabelEdit).toBeNull();
  });

  it("Esc keeps the label and its style as they were", () => {
    const { field, view } = open();
    act(() => {
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1, 7)));
      applyEditorMarks(view, { italic: true }, 11);
    });
    fireEvent.keyDown(field, { key: "Escape" });
    expect(label()?.textStyles).toBeUndefined();
  });

  it("opened and closed untouched, nothing is written", () => {
    const { field } = open();
    const before = useDiagramStore.getState().past.length;
    fireEvent.keyDown(field, { key: "Enter" });
    expect(useDiagramStore.getState().past.length).toBe(before);
  });
});
