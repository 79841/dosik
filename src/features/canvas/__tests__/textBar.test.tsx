import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { ReactFlowProvider } from "@xyflow/react";
import { TextSelection } from "prosemirror-state";
import { describe, expect, it, vi } from "vitest";

import { editorMarksState } from "../editorMarks";
import { TextBar } from "../TextBar";
import { editorViewOf, TextEditor } from "../TextEditor";

const open = (props: Partial<Parameters<typeof TextEditor>[0]> = {}) => {
  const onFinish = props.onFinish ?? vi.fn();
  render(
    <ReactFlowProvider>
      <TextEditor
        value="Charges cards"
        multiline
        styled
        m={11}
        ariaLabel="Description"
        onSave={vi.fn()}
        {...props}
        onFinish={onFinish}
      />
      <TextBar />
    </ReactFlowProvider>,
  );
  const view = editorViewOf(screen.getByRole("textbox", { name: "Description" }))!;
  return view;
};

const select = (view: ReturnType<typeof open>, from: number, to: number) =>
  act(() => {
    view.dispatch(
      view.state.tr.setSelection(TextSelection.create(view.state.doc, from + 1, to + 1)),
    );
  });

const bar = () => screen.getByRole("toolbar", { name: "Text" });

describe("the text bar (#282)", () => {
  it("is there only while a styled text is open", () => {
    render(
      <ReactFlowProvider>
        <TextBar />
      </ReactFlowProvider>,
    );
    expect(screen.queryByRole("toolbar", { name: "Text" })).toBeNull();
  });

  it("shows the selection's size step and px, and B I S", () => {
    open();
    expect(within(bar()).getByRole("button", { name: "Text size" })).toHaveTextContent("M11");
    for (const name of ["Bold", "Italic", "Strikethrough"]) {
      expect(within(bar()).getByRole("button", { name })).toHaveAttribute("aria-pressed", "false");
    }
  });

  it("B makes the selected words bold and lights up; again takes it off", () => {
    const view = open();
    select(view, 8, 13);
    fireEvent.click(within(bar()).getByRole("button", { name: "Bold" }));
    expect(editorMarksState(view, 11).bold).toBe(true);
    expect(within(bar()).getByRole("button", { name: "Bold" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.click(within(bar()).getByRole("button", { name: "Bold" }));
    expect(editorMarksState(view, 11).bold).toBe(false);
  });

  it("the size list: S M L XL with px, the one in use ticked; a pick sizes the selection", () => {
    const view = open();
    select(view, 8, 13);
    fireEvent.click(within(bar()).getByRole("button", { name: "Text size" }));
    const list = screen.getByRole("menu", { name: "Text size" });
    const items = within(list).getAllByRole("menuitemradio");
    expect(items.map((i) => i.textContent)).toEqual(["S9 px", "M11 px", "L15 px", "XL22 px"]);
    expect(items[1]).toHaveAttribute("aria-checked", "true");
    fireEvent.click(items[3]!);
    expect(editorMarksState(view, 11).size).toBe("XL");
    expect(screen.queryByRole("menu", { name: "Text size" })).toBeNull();
    expect(within(bar()).getByRole("button", { name: "Text size" })).toHaveTextContent("XL22");
  });

  it("mixed sizes read Mixed", () => {
    const view = open({ textStyle: { spans: [{ from: 0, to: 3, size: "L" }] } });
    select(view, 0, 13);
    expect(within(bar()).getByRole("button", { name: "Text size" })).toHaveTextContent("Mixed");
  });

  it("Other size… turns into a px field: Enter sets it (8–96), Esc goes back to the list", () => {
    const view = open();
    select(view, 0, 7);
    fireEvent.click(within(bar()).getByRole("button", { name: "Text size" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Other size…" }));
    const field = screen.getByRole("spinbutton", { name: "Size in px" });
    expect(field).toHaveFocus();
    fireEvent.keyDown(field, { key: "Escape" });
    expect(screen.getByRole("menuitem", { name: "Other size…" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("menuitem", { name: "Other size…" }));
    const again = screen.getByRole("spinbutton", { name: "Size in px" });
    fireEvent.change(again, { target: { value: "200" } });
    fireEvent.keyDown(again, { key: "Enter" });
    expect(editorMarksState(view, 11).size).toBe(96);
    expect(screen.queryByRole("menu", { name: "Text size" })).toBeNull();
  });

  it("a press on the bar keeps the focus in the text", () => {
    const view = open();
    const b = within(bar()).getByRole("button", { name: "Italic" });
    const down = fireEvent.mouseDown(b);
    expect(down).toBe(false);
    expect(view.hasFocus()).toBe(true);
  });
});

describe("the text bar across lines and away (#282)", () => {
  it("two bold lines selected read bold — a press takes it off", () => {
    const view = open({
      value: "ab\ncd\nef",
      textStyle: { spans: [{ from: 0, to: 5, bold: true }] },
    });
    // "ab" + break + "cd": positions 1..7 in the document
    act(() => {
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1, 7)));
    });
    expect(within(bar()).getByRole("button", { name: "Bold" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.click(within(bar()).getByRole("button", { name: "Bold" }));
    expect(editorMarksState(view, 11).bold).toBe(false);
  });

  it("a caret at a bold line's start reads what the editor will type: bold", () => {
    const view = open({ value: "ab\ncd", textStyle: { spans: [{ from: 3, to: 5, bold: true }] } });
    act(() => {
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 5, 5)));
    });
    expect(editorMarksState(view, 11).bold).toBe(true);
  });

  it("a click away from the px field keeps the text and closes it", () => {
    const onFinish = vi.fn();
    const view = open({ onFinish });
    act(() => {
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1, 8)));
    });
    fireEvent.click(within(bar()).getByRole("button", { name: "Text size" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Other size…" }));
    const field = screen.getByRole("spinbutton", { name: "Size in px" });
    fireEvent.blur(field, { relatedTarget: document.body });
    expect(onFinish).toHaveBeenCalledWith("commit", "Charges cards", false, undefined);
  });

  it("Enter on Other size… without a change sets nothing", () => {
    const view = open();
    act(() => {
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1, 8)));
    });
    fireEvent.click(within(bar()).getByRole("button", { name: "Text size" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Other size…" }));
    fireEvent.keyDown(screen.getByRole("spinbutton", { name: "Size in px" }), { key: "Enter" });
    expect(editorMarksState(view, 11).size).toBe("M");
    expect(screen.queryByRole("menu", { name: "Text size" })).toBeNull();
  });
});

describe("the text bar's list and the keyboard (#282)", () => {
  it("Esc with the size list open closes the list — the text stays open", () => {
    const onFinish = vi.fn();
    const view = open({ onFinish });
    fireEvent.click(within(bar()).getByRole("button", { name: "Text size" }));
    fireEvent.keyDown(view.dom, { key: "Escape" });
    expect(screen.queryByRole("menu", { name: "Text size" })).toBeNull();
    expect(onFinish).not.toHaveBeenCalled();
    expect(view.hasFocus()).toBe(true);
  });

  it("the list closed from its button with the px field focused: the focus goes back to the text", () => {
    const view = open();
    fireEvent.click(within(bar()).getByRole("button", { name: "Text size" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Other size…" }));
    expect(screen.getByRole("spinbutton", { name: "Size in px" })).toHaveFocus();
    fireEvent.click(within(bar()).getByRole("button", { name: "Text size" }));
    expect(view.hasFocus()).toBe(true);
  });
});

describe("Esc from the text while the px field is open (#282)", () => {
  it("closes the list — the typing and styles stay", () => {
    const onFinish = vi.fn();
    const view = open({ onFinish });
    fireEvent.click(within(bar()).getByRole("button", { name: "Text size" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Other size…" }));
    // back in the text, the list and its field still open
    act(() => view.focus());
    fireEvent.keyDown(view.dom, { key: "Escape" });
    expect(screen.queryByRole("menu", { name: "Text size" })).toBeNull();
    expect(onFinish).not.toHaveBeenCalled();
  });
});
