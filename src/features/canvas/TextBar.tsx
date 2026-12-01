import { useStore } from "@xyflow/react";
import { Bold, Check, ChevronDown, Italic, Strikethrough } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { FOCUS_RING } from "../../shared/lib/palette";
import { parsePx, sizePx, TEXT_STEPS, type TextSize } from "../../shared/lib/textStyle";
import { IconButton } from "../../shared/ui/IconButton";
import { useActiveTextEditor } from "./activeTextEditor";
import { applyEditorMarks, editorMarksState } from "./editorMarks";
import { TEXT_BAR_ATTR } from "./TextEditor";

/** the bar's height and its gap over the shape (#282, EditBar-TextBar) */
const BAR_H = 36;
const GAP = 8;

/** what the text sits in — the bar centres over it: a shape, or a line's label */
const anchorOf = (dom: Element): Element =>
  dom.closest(".react-flow__node") ?? dom.closest("[data-label-pill]") ?? dom;

/** keeps the focus in the open text — a press on the bar must not close it */
const keepFocus = (e: React.MouseEvent) => e.preventDefault();

/**
 * The text bar (#282, T2): while a text that takes styles is open — a caret
 * or a selection in it — a small bar floats 8px over its shape (under it
 * when there is no room above) with the size and bold · italic ·
 * strikethrough for the selection, or for what is typed next at a caret.
 * Its size on screen does not follow the zoom.
 */
export const TextBar = () => {
  const editor = useActiveTextEditor((s) => s.editor);
  // pan and zoom move the shape under it
  useStore((s) => s.transform);
  const [listOpen, setListOpen] = useState(false);
  const [other, setOther] = useState<string | null>(null);
  const [place, setPlace] = useState<{ left: number; top: number; below: boolean } | null>(null);

  // re-placed after every render: the text, its shape or the view may have moved
  useLayoutEffect(() => {
    if (!editor) {
      setPlace(null);
      setListOpen(false);
      setOther(null);
      return;
    }
    const box = anchorOf(editor.view.dom).getBoundingClientRect();
    // the room counts from the canvas's top — never over the toolbar above it
    const top = editor.view.dom.closest(".react-flow")?.getBoundingClientRect().top ?? 0;
    const roomAbove = box.top - GAP - BAR_H >= top;
    const next = {
      left: box.left + box.width / 2,
      top: roomAbove ? box.top - GAP - BAR_H : box.bottom + GAP,
      below: !roomAbove,
    };
    setPlace((prev) =>
      prev && prev.left === next.left && prev.top === next.top && prev.below === next.below
        ? prev
        : next,
    );
  });

  // Esc with the size list open closes the list, not the text: caught before the
  // editor sees it. In the px field Esc is the field's own (back to the list).
  useEffect(() => {
    if (!listOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (e.target instanceof Element && e.target.closest(`[${TEXT_BAR_ATTR}]`)) return;
      e.preventDefault();
      e.stopPropagation();
      setListOpen(false);
      setOther(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [listOpen]);

  // the list or its px field gone with the focus in it: the focus goes back to the text, never to the page
  const fieldOpen = listOpen && other !== null;
  const hadField = useRef(false);
  useEffect(() => {
    const had = hadField.current;
    hadField.current = fieldOpen;
    if (!editor || fieldOpen || !had) return;
    const active = document.activeElement;
    if (
      active === document.body ||
      (active instanceof Element && active.closest(`[${TEXT_BAR_ATTR}]`))
    ) {
      editor.view.focus();
    }
  }, [editor, fieldOpen]);

  if (!editor || !place) return null;
  const { view, m } = editor;
  const state = editorMarksState(view, m);
  const step = state.size === "mixed" ? null : (TEXT_STEPS.find((s) => s === state.size) ?? null);
  const px = state.size === "mixed" ? null : sizePx(state.size, m);
  const apply = (marks: Parameters<typeof applyEditorMarks>[1]) => applyEditorMarks(view, marks, m);
  const pick = (size: TextSize) => {
    apply({ size });
    setListOpen(false);
    setOther(null);
  };
  /** the px field's size, set — unless it still shows what the text is drawn at */
  const setOtherSize = () => {
    const size = other === null ? undefined : parsePx(other);
    if (size === undefined || other === otherStart) {
      setListOpen(false);
      setOther(null);
    } else {
      pick(size);
    }
  };
  const otherStart = String(px ?? m);

  return createPortal(
    <div
      {...{ [TEXT_BAR_ATTR]: "" }}
      role="toolbar"
      aria-label="Text"
      className="nodelete fixed z-50 flex h-9 -translate-x-1/2 items-center gap-0.5 whitespace-nowrap rounded-lg bg-surface px-1 shadow-raised"
      style={{ left: place.left, top: place.top }}
      onMouseDown={keepFocus}
    >
      <div className="relative">
        <button
          type="button"
          aria-label="Text size"
          aria-haspopup="menu"
          aria-expanded={listOpen}
          onMouseDown={keepFocus}
          onClick={() => {
            setListOpen((v) => !v);
            setOther(null);
          }}
          className={`flex h-7 items-center gap-1.5 rounded-md pr-1.5 pl-2 text-[12px] font-semibold text-ink hover:bg-hover aria-expanded:bg-selected ${FOCUS_RING}`}
        >
          {state.size === "mixed" ? "Mixed" : step}
          {px !== null ? <span className="font-medium text-muted tabular-nums">{px}</span> : null}
          <ChevronDown size={12} strokeWidth={2} aria-hidden="true" className="text-muted" />
        </button>
        {listOpen ? (
          <div
            role="menu"
            aria-label="Text size"
            // opens upward so the words stay in sight; down when the bar sits under the shape
            className={`absolute left-0 z-50 flex w-[148px] flex-col rounded-[10px] bg-surface p-1 shadow-popover ${place.below ? "top-full mt-1" : "bottom-full mb-1"}`}
          >
            {TEXT_STEPS.map((s) => (
              <button
                key={s}
                type="button"
                role="menuitemradio"
                aria-checked={state.size === s}
                onMouseDown={keepFocus}
                onClick={() => pick(s)}
                className={`flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] font-medium text-ink hover:bg-hover ${FOCUS_RING}`}
              >
                <span className="flex w-3.5" aria-hidden="true">
                  {state.size === s ? <Check size={13} strokeWidth={2.25} /> : null}
                </span>
                <span className="flex-1 text-left">{s}</span>
                <span className="text-muted tabular-nums">{sizePx(s, m)} px</span>
              </button>
            ))}
            <hr className="my-1 h-px border-0 bg-line" />
            {other === null ? (
              <button
                type="button"
                role="menuitem"
                onMouseDown={keepFocus}
                onClick={() => setOther(otherStart)}
                className={`flex h-7 items-center rounded-md px-2 pl-7 text-[12px] font-medium text-ink hover:bg-hover ${FOCUS_RING}`}
              >
                Other size…
              </button>
            ) : (
              <div className="flex flex-col gap-0.5 px-2 pt-0.5 pb-1.5">
                <label className="flex h-[26px] items-center gap-1.5 text-[12px] font-medium text-ink">
                  <span className="flex-1">Other size</span>
                  <input
                    type="number"
                    min={8}
                    max={96}
                    aria-label="Size in px"
                    // the field opens to be typed in
                    autoFocus
                    value={other}
                    onChange={(e) => setOther(e.target.value)}
                    onKeyDown={(e) => {
                      // the canvas and the open text must not see these keys
                      e.stopPropagation();
                      if (e.key === "Enter") {
                        e.preventDefault();
                        setOtherSize();
                        view.focus();
                      } else if (e.key === "Escape") {
                        e.preventDefault();
                        setOther(null);
                        view.focus();
                      } else if (e.key === "Tab") {
                        // the field is the bar's one stop: Tab goes back to the text
                        e.preventDefault();
                        view.focus();
                      }
                    }}
                    className="h-6 w-[46px] appearance-none rounded-[5px] bg-surface px-1.5 text-right text-[12px] font-semibold text-ink tabular-nums outline-none ring-[1.5px] ring-ink ring-inset [&::-webkit-inner-spin-button]:appearance-none"
                    // a click away from here keeps the text, as one away from the text does
                    onBlur={(e) => {
                      const next = e.relatedTarget;
                      if (
                        next instanceof Node &&
                        (e.currentTarget.closest(`[${TEXT_BAR_ATTR}]`)?.contains(next) ||
                          view.dom.contains(next))
                      )
                        return;
                      editor.commit();
                    }}
                  />
                  <span className="text-[11px] text-muted">px</span>
                </label>
                <span className="text-[10.5px] text-muted">8–96 · ↵ sets it · Esc goes back</span>
              </div>
            )}
          </div>
        ) : null}
      </div>
      <span aria-hidden="true" className="mx-[3px] h-4 w-px bg-line" />
      <IconButton
        label="Bold"
        size={28}
        tooltip={place.below ? "below" : "above"}
        pressed={state.bold}
        onClick={() => apply({ bold: !state.bold })}
      >
        <Bold size={15} strokeWidth={2.25} aria-hidden="true" />
      </IconButton>
      <IconButton
        label="Italic"
        size={28}
        tooltip={place.below ? "below" : "above"}
        pressed={state.italic}
        onClick={() => apply({ italic: !state.italic })}
      >
        <Italic size={15} strokeWidth={2} aria-hidden="true" />
      </IconButton>
      <IconButton
        label="Strikethrough"
        size={28}
        tooltip={place.below ? "below" : "above"}
        pressed={state.strike}
        onClick={() => apply({ strike: !state.strike })}
      >
        <Strikethrough size={15} strokeWidth={2} aria-hidden="true" />
      </IconButton>
    </div>,
    document.body,
  );
};
