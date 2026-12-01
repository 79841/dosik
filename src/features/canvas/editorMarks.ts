import type { Node as DocNode, Mark } from "prosemirror-model";
import type { EditorView } from "prosemirror-view";

import { type MarksState, marksState, stepOf, type TextMarks } from "../../shared/lib/textStyle";
import { docToStyle, docToText, sizeMark, textSchema } from "./textDoc";

/** a document position as an offset in the text (UTF-16), line breaks counting one */
export const posToTextOffset = (doc: DocNode, pos: number): number => {
  let offset = 0;
  let at = 0;
  for (let i = 0; i < doc.childCount; i++) {
    const line = doc.child(i);
    const start = at + 1;
    const end = start + line.content.size;
    if (pos <= end) return offset + Math.max(0, pos - start);
    offset += line.content.size + 1;
    at += line.nodeSize;
  }
  return Math.max(0, offset - 1);
};

const fromMarks = (marks: readonly Mark[], m: number): MarksState => {
  const size = marks.find((mk) => mk.type.name === "size")?.attrs.size ?? "M";
  return {
    bold: marks.some((mk) => mk.type.name === "bold"),
    italic: marks.some((mk) => mk.type.name === "italic"),
    strike: marks.some((mk) => mk.type.name === "strike"),
    size: stepOf(size, m) ?? size,
  };
};

/** what the editor's selection has — for a caret, what will be typed next (#282) */
export const editorMarksState = (view: EditorView, m: number): MarksState => {
  const { state } = view;
  const { from, to, empty } = state.selection;
  if (empty && state.storedMarks) return fromMarks(state.storedMarks, m);
  const text = docToText(state.doc);
  const style = docToStyle(state.doc, undefined);
  return marksState(
    text,
    style,
    posToTextOffset(state.doc, from),
    posToTextOffset(state.doc, to),
    m,
  );
};

/**
 * Marks given to the selection — to the words selected, or with a caret to
 * what is typed next. A size of M takes the size off (the text's own size).
 */
export const applyEditorMarks = (view: EditorView, marks: TextMarks, m: number): void => {
  const { state } = view;
  const { from, to, empty } = state.selection;
  let tr = state.tr;
  for (const key of ["bold", "italic", "strike"] as const) {
    const on = marks[key];
    if (on === undefined) continue;
    const type = textSchema.marks[key];
    if (empty) tr = on ? tr.addStoredMark(type.create()) : tr.removeStoredMark(type);
    else tr = on ? tr.addMark(from, to, type.create()) : tr.removeMark(from, to, type);
  }
  if (marks.size !== undefined) {
    const type = textSchema.marks.size;
    if (marks.size === "M") {
      tr = empty ? tr.removeStoredMark(type) : tr.removeMark(from, to, type);
    } else {
      const mark = sizeMark(marks.size, m);
      tr = empty ? tr.addStoredMark(mark) : tr.addMark(from, to, mark);
    }
  }
  view.dispatch(tr);
  view.focus();
};
