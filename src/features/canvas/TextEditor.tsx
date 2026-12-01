import { baseKeymap, splitBlockKeepMarks, toggleMark } from "prosemirror-commands";
import { history, redo, undo } from "prosemirror-history";
import { keymap } from "prosemirror-keymap";
import { Slice } from "prosemirror-model";
import { EditorState, Plugin, TextSelection } from "prosemirror-state";
import { Decoration, DecorationSet, EditorView } from "prosemirror-view";
import { type CSSProperties, useEffect, useLayoutEffect, useRef } from "react";

import { useCommitDrafts } from "../../shared/lib/commitDrafts";
import { type TextStyle, wholeLetter } from "../../shared/lib/textStyle";
import {
  clearActiveTextEditor,
  setActiveTextEditor,
  touchActiveTextEditor,
} from "./activeTextEditor";
import {
  docToStyle,
  docToText,
  letterMarks,
  textOffsetToPos,
  textSchema,
  textToDoc,
} from "./textDoc";

/** a text's length in characters, as the store's limits count them (code points) */
const charCount = (doc: ReturnType<typeof textToDoc>): number => [...docToText(doc)].length;

/** how an editor closed: kept (Enter, a click away), dropped (Esc), or kept and moving on (Tab) */
export type EditorFinish = "commit" | "cancel" | "next" | "prev";

/** the editor views by their DOM — the tests (and the app's eval checks) reach a view through it */
const views = new WeakMap<Element, EditorView>();
export const editorViewOf = (dom: Element | null): EditorView | undefined =>
  dom ? views.get(dom) : undefined;

export interface TextEditorProps {
  /** the text it opens with */
  value: string;
  /** Shift+Enter starts a new line (a compartment's new row); off for a badge or stereotype */
  multiline: boolean;
  /** one line that never wraps — an icon's name, a frame's title */
  nowrap?: boolean;
  /** what is selected when it opens, in text offsets — the whole text by default */
  select?: [number, number];
  /** at most this many characters; the store trims to the same */
  maxLength?: number;
  ariaLabel: string;
  /** on the editable element — the drawn text's own font, size, colour and alignment */
  className?: string;
  /** on the element holding it — its place and size in the shape */
  hostClassName?: string;
  style?: CSSProperties;
  /**
   * The colour scheme its selection is drawn in, when it differs from the
   * page's: a tile stays light in the dark theme ("light"), a step circle is
   * the ink — the opposite of the page. Without it the selection would be
   * white words on pale blue.
   */
  scheme?: "light" | "dark";
  /** stretches of each line drawn in another colour, as the drawn text has them — a member's visibility mark */
  tintLine?: (line: string) => { from: number; to: number; color: string }[];
  /**
   * The text takes styles (#282): it opens with `textStyle`, ⌘B · ⌘I · ⌘⇧X
   * style the selection, the text bar floats over it, and every callback is
   * handed the style as it stands after the text. Off for a badge and a
   * stereotype — fixed tags.
   */
  styled?: boolean;
  textStyle?: TextStyle;
  /** the text's own size (its M) in px — what the size steps count from */
  m?: number;
  /**
   * Each line's height, as the card draws its rows (#282): a row with a big
   * word is taller, and the editor's lines stay on the drawn rows
   */
  lineHeights?: number[];
  /** every change, as text — a compartment's card grows with its rows */
  onChange?: (text: string, style?: TextStyle) => void;
  /**
   * Closed: how, the text as it stands, and whether it was touched at all —
   * an untouched editor must not write back over a change made meanwhile (an
   * agent's, the edit bar's)
   */
  onFinish: (how: EditorFinish, text: string, touched: boolean, style?: TextStyle) => void;
  /** Save (⌘S): write what is typed so far and stay open (#219); `touched` as for `onFinish` */
  onSave: (text: string, touched: boolean, style?: TextStyle) => void;
}

/** what the text bar is made of — a focus moving into it is not the text closing */
export const TEXT_BAR_ATTR = "data-text-bar";

/**
 * A shape's text, edited where it is drawn (#281): one block per line
 * (`textDoc`), on ProseMirror so typing — Korean composition above all —
 * selection and undo inside the text are a proven editor's, not ours.
 *
 * Enter keeps the text, Shift+Enter breaks the line, Esc drops the typing,
 * a click away keeps it — each closes it once, whichever comes first.
 * Tab / Shift+Tab hand the text over and leave the rest to the owner: it
 * opens the next text (this editor goes) or, on a shape with one text, keeps
 * this one going. The blur its own unmount may bring is ignored — the editor
 * is torn down in a layout effect, before its element leaves the page.
 */
export const TextEditor = ({
  value,
  multiline,
  nowrap = false,
  select,
  maxLength,
  ariaLabel,
  className = "",
  hostClassName = "",
  style,
  scheme,
  tintLine,
  styled = false,
  textStyle,
  m = 12,
  lineHeights,
  onChange,
  onFinish,
  onSave,
}: TextEditorProps) => {
  const host = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  // the latest callbacks, read when a key or a blur needs them
  const latest = useRef({ onChange, onFinish });
  latest.current = { onChange, onFinish };
  // the rows' heights, read by the decorations each time they are drawn
  const heights = useRef(lineHeights);
  heights.current = lineHeights;
  const heightsKey = lineHeights?.join(",");
  // new heights redraw the lines — a transaction that changes nothing else
  useEffect(() => {
    const view = viewRef.current;
    if (view && heightsKey !== undefined)
      view.dispatch(view.state.tr.setMeta("lineHeights", heightsKey));
  }, [heightsKey]);

  // the text it opened with — whether the editor was touched is measured against it
  const opened = useRef<ReturnType<typeof textToDoc> | null>(null);
  const touched = (view: EditorView) =>
    opened.current === null || !view.state.doc.eq(opened.current);

  /** the style after the text, for a styled text — the callbacks' last argument */
  const styleOf = (view: EditorView): [] | [TextStyle | undefined] =>
    styled ? [docToStyle(view.state.doc, textStyle)] : [];

  useCommitDrafts(true, () => {
    const view = viewRef.current;
    if (!view) return;
    onSave(docToText(view.state.doc), touched(view), ...styleOf(view));
    // what is saved is the new starting point: closing untouched after it writes nothing
    opened.current = view.state.doc;
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: the editor is made once per opening; its text then lives in it
  useLayoutEffect(() => {
    const mount = host.current;
    if (!mount) return;
    let closed = false;
    const finish = (how: EditorFinish): boolean => {
      if (closed) return true;
      // Tab moves on, and the owner may keep this editor going
      if (how === "commit" || how === "cancel") closed = true;
      latest.current.onFinish(how, docToText(view.state.doc), touched(view), ...styleOf(view));
      // kept going after Tab wrote it, what it holds is the new starting point
      if (!closed) opened.current = view.state.doc;
      return true;
    };
    const plugins = [
      history(),
      keymap({
        Enter: () => finish("commit"),
        // a new row goes on in the marks of the one it splits from
        "Shift-Enter": (state, dispatch) =>
          multiline ? splitBlockKeepMarks(state, dispatch) : true,
        Escape: () => finish("cancel"),
        Tab: () => finish("next"),
        "Shift-Tab": () => finish("prev"),
        "Mod-z": undo,
        "Shift-Mod-z": redo,
        "Mod-y": redo,
        // a fixed tag takes no style: the keys do nothing rather than the webview's own bold
        "Mod-b": styled ? toggleMark(textSchema.marks.bold) : () => true,
        "Mod-i": styled ? toggleMark(textSchema.marks.italic) : () => true,
        "Shift-Mod-x": styled ? toggleMark(textSchema.marks.strike) : () => true,
      }),
      keymap(baseKeymap),
    ];
    // a caret on an empty line types in the text's whole marks (#282): a name
    // opened empty at the size the diagram remembers keeps it once typed
    const whole = styled ? letterMarks(wholeLetter(value, textStyle), m) : [];
    if (whole.length > 0) {
      plugins.push(
        new Plugin({
          appendTransaction: (_trs, _old, state) => {
            const { selection, storedMarks } = state;
            if (!selection.empty || storedMarks || selection.$from.parent.content.size > 0)
              return null;
            return state.tr.setStoredMarks(whole);
          },
        }),
      );
    }
    if (lineHeights) {
      plugins.push(
        new Plugin({
          props: {
            decorations: (state) => {
              const rows: Decoration[] = [];
              state.doc.forEach((line, offset, index) => {
                const h = heights.current?.[index];
                if (h !== undefined) {
                  rows.push(
                    Decoration.node(offset, offset + line.nodeSize, {
                      style: `height: ${h}px; line-height: ${h}px`,
                    }),
                  );
                }
              });
              return DecorationSet.create(state.doc, rows);
            },
          },
        }),
      );
    }
    if (tintLine) {
      plugins.push(
        new Plugin({
          props: {
            decorations: (state) => {
              const marks: Decoration[] = [];
              state.doc.forEach((line, offset) => {
                for (const { from, to, color } of tintLine(line.textContent)) {
                  const start = offset + 1;
                  marks.push(
                    Decoration.inline(start + from, start + to, { style: `color: ${color}` }),
                  );
                }
              });
              return DecorationSet.create(state.doc, marks);
            },
          },
        }),
      );
    }
    /** `text` cut to what the limit leaves room for, the selection being replaced */
    const roomFor = (v: EditorView, text: string): string => {
      if (maxLength === undefined) return text;
      const { from, to } = v.state.selection;
      const used = charCount(v.state.doc) - [...v.state.doc.textBetween(from, to, "\n")].length;
      return [...text].slice(0, Math.max(0, maxLength - used)).join("");
    };
    if (maxLength !== undefined) {
      plugins.push(
        new Plugin({
          // a change that grows the text past the limit is refused — never
          // one mid-composition, where refusing would break the IME's word
          // (the store trims what is kept to the same limit), and never one
          // that shortens it, so a text gone past the limit can be cut back
          filterTransaction: (tr) =>
            !tr.docChanged ||
            tr.getMeta("composition") !== undefined ||
            charCount(tr.doc) <= maxLength ||
            charCount(tr.doc) <= charCount(tr.before),
        }),
      );
    }
    const doc = textToDoc(value, styled ? textStyle : undefined, m);
    opened.current = doc;
    const [from, to] = select ?? [0, value.length];
    const selection = TextSelection.create(
      doc,
      textOffsetToPos(doc, from),
      textOffsetToPos(doc, to),
    );
    const state = EditorState.create({
      doc,
      plugins,
      selection,
      // opened on an empty line (a new name, a new row): what is typed takes the whole marks
      storedMarks:
        whole.length > 0 && selection.empty && selection.$from.parent.content.size === 0
          ? whole
          : null,
    });
    const view: EditorView = new EditorView(mount, {
      state,
      attributes: {
        role: "textbox",
        "aria-label": ariaLabel,
        "aria-multiline": multiline ? "true" : "false",
        // WKWebView capitalises, corrects and underlines words in an editable
        // element otherwise — wrong for every name and identifier (#174)
        spellcheck: "false",
        autocapitalize: "off",
        autocorrect: "off",
        class: `select-text outline-none ${nowrap || !multiline ? "whitespace-pre" : "whitespace-pre-wrap break-words"} ${className}`,
      },
      dispatchTransaction: (tr) => {
        view.updateState(view.state.apply(tr));
        if (tr.docChanged) latest.current.onChange?.(docToText(view.state.doc), ...styleOf(view));
        if (styled) touchActiveTextEditor(view);
      },
      // pasted text: one line for a one-line text, and cut to what the limit
      // leaves room for rather than refused whole
      transformPastedText: (text, _plain, v) =>
        roomFor(v, multiline ? text : text.replace(/\s*\r?\n\s*/g, " ")),
      // copied rich text (another editor's lines): one line for a one-line
      // text, and cut to the limit's room as plain text is
      transformPasted: (slice, v) => {
        const lines: string[] = [];
        slice.content.forEach((line) => {
          lines.push(line.textContent);
        });
        const text = multiline ? lines.join("\n") : lines.join(" ").replace(/\s+/g, " ").trim();
        const fitted = roomFor(v, text);
        if (fitted === lines.join("\n")) return slice;
        return new Slice(textToDoc(fitted).content, 1, 1);
      },
      handleDOMEvents: {
        blur: (_v, event) => {
          // into the text bar (its px field) is still styling this text
          const next = (event as FocusEvent).relatedTarget;
          if (next instanceof Element && next.closest(`[${TEXT_BAR_ATTR}]`)) return false;
          finish("commit");
          return false;
        },
      },
    });
    viewRef.current = view;
    views.set(view.dom, view);
    if (styled) setActiveTextEditor(view, m, () => finish("commit"));
    view.focus();
    return () => {
      closed = true;
      clearActiveTextEditor(view);
      views.delete(view.dom);
      viewRef.current = null;
      view.destroy();
    };
  }, []);

  return (
    <div
      ref={host}
      // a drag must not move the shape, a double-click must not reopen it
      // as another text, a right-click opens the system's text menu (D3)
      className={`nodrag nowheel pointer-events-auto ${hostClassName}`}
      style={scheme ? { colorScheme: scheme, ...style } : style}
      onDoubleClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    />
  );
};
