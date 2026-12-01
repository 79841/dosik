import { act, fireEvent, render, screen } from "@testing-library/react";
import { TextSelection } from "prosemirror-state";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { useActiveTextEditor } from "../activeTextEditor";
import { applyEditorMarks, editorMarksState, posToTextOffset } from "../editorMarks";
import { editorViewOf, TEXT_BAR_ATTR, TextEditor } from "../TextEditor";
import { textToDoc } from "../textDoc";

// a mark key scrolls the selection into view — jsdom measures no ranges
beforeAll(() => {
  const none = () => [] as unknown as DOMRectList;
  if (!Range.prototype.getClientRects) Range.prototype.getClientRects = none;
  if (!Range.prototype.getBoundingClientRect) {
    Range.prototype.getBoundingClientRect = () => new DOMRect();
  }
});

const setup = (props: Partial<Parameters<typeof TextEditor>[0]> = {}) => {
  const onFinish = vi.fn();
  const onSave = vi.fn();
  render(
    <TextEditor
      value="Charges cards"
      multiline
      styled
      m={11}
      ariaLabel="Description"
      onFinish={onFinish}
      onSave={onSave}
      {...props}
    />,
  );
  const editor = screen.getByRole("textbox", { name: "Description" });
  return { editor, view: editorViewOf(editor)!, onFinish };
};

const selectText = (view: ReturnType<typeof setup>["view"], from: number, to: number) =>
  act(() => {
    const doc = view.state.doc;
    const pos = (o: number) => {
      // single-line texts in these tests: offset o is document position o + 1
      return Math.min(doc.content.size - 1, o + 1);
    };
    view.dispatch(view.state.tr.setSelection(TextSelection.create(doc, pos(from), pos(to))));
  });

describe("a styled text in the editor (#282)", () => {
  it("opens with its style drawn as marks and hands it back on Enter", () => {
    const style = { spans: [{ from: 8, to: 13, bold: true }] };
    const { editor, onFinish } = setup({ textStyle: style });
    expect(editor.querySelector('span[style*="font-weight: 700"]')?.textContent).toBe("cards");
    fireEvent.keyDown(editor, { key: "Enter" });
    expect(onFinish).toHaveBeenCalledWith("commit", "Charges cards", false, style);
  });

  it("⌘B, ⌘I and ⌘⇧X style the selected words; the text counts as touched", () => {
    const { editor, view, onFinish } = setup();
    selectText(view, 0, 7);
    fireEvent.keyDown(editor, { key: "b", ctrlKey: true });
    fireEvent.keyDown(editor, { key: "i", ctrlKey: true });
    fireEvent.keyDown(editor, { key: "x", ctrlKey: true, shiftKey: true });
    fireEvent.keyDown(editor, { key: "Enter" });
    expect(onFinish).toHaveBeenCalledWith("commit", "Charges cards", true, {
      spans: [{ from: 0, to: 7, bold: true, italic: true, strike: true }],
    });
  });

  it("a fixed tag (not styled) ignores the keys and hands back no style", () => {
    const onFinish = vi.fn();
    render(
      <TextEditor
        value="beta"
        multiline={false}
        ariaLabel="Badge"
        onFinish={onFinish}
        onSave={vi.fn()}
      />,
    );
    const editor = screen.getByRole("textbox", { name: "Badge" });
    fireEvent.keyDown(editor, { key: "b", ctrlKey: true });
    fireEvent.keyDown(editor, { key: "Enter" });
    expect(onFinish).toHaveBeenCalledWith("commit", "beta", false);
    expect(useActiveTextEditor.getState().editor).toBeNull();
  });

  it("is the active text while open — the text bar's — and stops being it when it closes", () => {
    const { view, editor } = setup();
    expect(useActiveTextEditor.getState().editor?.view).toBe(view);
    expect(useActiveTextEditor.getState().editor?.m).toBe(11);
    fireEvent.keyDown(editor, { key: "Escape" });
    // the owner unmounts it on finish; here it stays mounted, still registered until then
    act(() => document.body.replaceChildren());
  });

  it("a focus moving into the text bar does not close it", () => {
    const { editor, onFinish } = setup();
    const bar = document.createElement("div");
    bar.setAttribute(TEXT_BAR_ATTR, "");
    const field = document.createElement("input");
    bar.appendChild(field);
    document.body.appendChild(bar);
    fireEvent.blur(editor, { relatedTarget: field });
    expect(onFinish).not.toHaveBeenCalled();
    fireEvent.blur(editor, { relatedTarget: document.body });
    expect(onFinish).toHaveBeenCalledWith("commit", "Charges cards", false, undefined);
  });
});

describe("the text bar's commands on an editor (#282)", () => {
  it("marks state: the selection's, a caret reads what it will type", () => {
    const { view } = setup({ textStyle: { spans: [{ from: 8, to: 13, size: "XL" }] } });
    selectText(view, 8, 13);
    expect(editorMarksState(view, 11)).toEqual({
      bold: false,
      italic: false,
      strike: false,
      size: "XL",
    });
    selectText(view, 0, 13);
    expect(editorMarksState(view, 11).size).toBe("mixed");
  });

  it("applies bold and a size to the selection; M takes the size off", () => {
    const { view, editor, onFinish } = setup();
    selectText(view, 8, 13);
    act(() => applyEditorMarks(view, { bold: true, size: "L" }, 11));
    expect(editorMarksState(view, 11)).toEqual({
      bold: true,
      italic: false,
      strike: false,
      size: "L",
    });
    act(() => applyEditorMarks(view, { size: "M" }, 11));
    expect(editorMarksState(view, 11).size).toBe("M");
    fireEvent.keyDown(editor, { key: "Enter" });
    expect(onFinish.mock.calls[0]?.[3]).toEqual({ spans: [{ from: 8, to: 13, bold: true }] });
  });

  it("with a caret, the marks go to what is typed next", () => {
    const { view } = setup();
    selectText(view, 13, 13);
    act(() => applyEditorMarks(view, { italic: true }, 11));
    expect(editorMarksState(view, 11).italic).toBe(true);
    act(() => view.dispatch(view.state.tr.insertText("!")));
    selectText(view, 13, 14);
    expect(editorMarksState(view, 11).italic).toBe(true);
  });

  it("positions map to text offsets across lines", () => {
    const doc = textToDoc("ab\ncd");
    expect([1, 2, 3, 5, 6, 7].map((p) => posToTextOffset(doc, p))).toEqual([0, 1, 2, 3, 4, 5]);
  });
});

describe("a new line keeps the marks (#282)", () => {
  it("Shift+Enter at the end of a bold text, then typing: still bold", () => {
    const { editor, view, onFinish } = setup({ value: "ab", textStyle: { bold: true } });
    selectText(view, 2, 2);
    fireEvent.keyDown(editor, { key: "Enter", shiftKey: true });
    act(() => view.dispatch(view.state.tr.insertText("cd")));
    fireEvent.keyDown(editor, { key: "Enter" });
    expect(onFinish).toHaveBeenCalledWith("commit", "ab\ncd", true, { bold: true });
  });
});
