import type { EditorView } from "prosemirror-view";
import { create } from "zustand";

/**
 * The open text that takes styles (#282) — the text bar floats over it and
 * styles its selection. `tick` moves on every change of text or selection so
 * the bar re-reads what the selection has.
 */
export interface ActiveTextEditor {
  view: EditorView;
  /** the text's own size, its M, in px */
  m: number;
  tick: number;
}

export const useActiveTextEditor = create<{ editor: ActiveTextEditor | null }>(() => ({
  editor: null,
}));

export const setActiveTextEditor = (view: EditorView, m: number): void =>
  useActiveTextEditor.setState({ editor: { view, m, tick: 0 } });

export const touchActiveTextEditor = (view: EditorView): void => {
  const editor = useActiveTextEditor.getState().editor;
  if (editor?.view === view)
    useActiveTextEditor.setState({ editor: { ...editor, tick: editor.tick + 1 } });
};

export const clearActiveTextEditor = (view: EditorView): void => {
  if (useActiveTextEditor.getState().editor?.view === view) {
    useActiveTextEditor.setState({ editor: null });
  }
};
