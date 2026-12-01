import { useRef, useState } from "react";

import { keyshortcuts, shortcutLabel } from "../../shared/lib/shortcutLabel";
import { parsePx, sizePx, TEXT_STEPS, type TextStep } from "../../shared/lib/textStyle";
import { PLAIN_TEXT } from "../../shared/ui/plainText";
import {
  applyWholeEdit,
  markEdit,
  sizeEdit,
  type WholeEdit,
  type WholeText,
  wholeState,
} from "../inspector/wholeTextStyles";
import { MenuItem, MenuSubmenu } from "./menuParts";

/**
 * Size ›, Bold, Italic, Strikethrough for all of some texts (#282,
 * `Canvas-RightClick`): a text's own menu, and the Text › of a shape's menu
 * (every picked name) and a line's (its centre label). A press is one undo
 * step and closes the menu; a size is remembered for the next shape or line.
 */
export const TextStyleItems = ({ texts, close }: { texts: WholeText[]; close: () => void }) => {
  const state = wholeState(texts);
  const apply = (edit: WholeEdit) => {
    applyWholeEdit(edit);
    close();
  };
  return (
    <>
      {/* as wide as Other size's field once it is open, the board's 104 till then */}
      <MenuSubmenu label="Size" width="w-max min-w-26">
        <SizeItems texts={texts} step={state.step} px={state.px} apply={apply} />
      </MenuSubmenu>
      <MenuItem
        role="menuitemcheckbox"
        checked={state.bold}
        hint={shortcutLabel("B")}
        keys={keyshortcuts("B")}
        onClick={() => apply(markEdit(texts, "bold"))}
      >
        Bold
      </MenuItem>
      <MenuItem
        role="menuitemcheckbox"
        checked={state.italic}
        hint={shortcutLabel("I")}
        keys={keyshortcuts("I")}
        onClick={() => apply(markEdit(texts, "italic"))}
      >
        Italic
      </MenuItem>
      <MenuItem
        role="menuitemcheckbox"
        checked={state.strike}
        hint={shortcutLabel("X", undefined, { shift: true })}
        keys={keyshortcuts("X", undefined, { shift: true })}
        onClick={() => apply(markEdit(texts, "strike"))}
      >
        Strikethrough
      </MenuItem>
    </>
  );
};

/** S M L XL with their px from the texts' own size (none shown when the texts differ), then Other… */
const SizeItems = ({
  texts,
  step,
  px,
  apply,
}: {
  texts: WholeText[];
  step: TextStep | undefined;
  px: number | undefined;
  apply: (edit: WholeEdit) => void;
}) => {
  const [other, setOther] = useState(false);
  const otherItem = useRef<HTMLButtonElement>(null);
  const pxOf = (s: TextStep): string | undefined => {
    const all = texts.map((t) => sizePx(s, t.m));
    return all.every((p) => p === all[0]) ? String(all[0]) : undefined;
  };
  return (
    <>
      {TEXT_STEPS.map((s) => (
        <MenuItem
          key={s}
          role="menuitemradio"
          checked={step === s}
          hint={pxOf(s)}
          onClick={() => apply(sizeEdit(texts, s))}
        >
          {s}
        </MenuItem>
      ))}
      <div className="my-1 h-px bg-line" />
      {other ? (
        <OtherSize
          px={px}
          // Enter on the size it opened with changes nothing — no step, nothing remembered
          onSet={(size) => (size === px ? apply({ changes: [] }) : apply(sizeEdit(texts, size)))}
          onBack={() => {
            setOther(false);
            // after the list is back
            requestAnimationFrame(() => otherItem.current?.focus());
          }}
        />
      ) : (
        <MenuItem ref={otherItem} checked={false} onClick={() => setOther(true)}>
          Other…
        </MenuItem>
      )}
    </>
  );
};

/**
 * Other… once chosen: a px field in its place in the list (`EditBar-TextBar`
 * 6) — 8 to 96, Enter sets it, Esc goes back to the list. Its keys are its
 * own: the arrows move the caret, not the menu.
 */
const OtherSize = ({
  px,
  onSet,
  onBack,
}: {
  px: number | undefined;
  onSet: (size: number) => void;
  onBack: () => void;
}) => {
  const [value, setValue] = useState(px === undefined ? "" : String(px));
  return (
    <div className="flex flex-col gap-0.5 px-2 pt-[3px] pb-1.5">
      <div className="flex h-[26px] items-center gap-1.5">
        <span className="flex-1 whitespace-nowrap text-[12px] font-medium text-muted-strong">
          Other size
        </span>
        <input
          {...PLAIN_TEXT}
          // chosen to be typed into
          autoFocus
          type="text"
          inputMode="numeric"
          aria-label="Size in px"
          value={value}
          onFocus={(ev) => ev.currentTarget.select()}
          onChange={(ev) => setValue(ev.target.value)}
          onKeyDown={(ev) => {
            ev.stopPropagation();
            if (ev.key === "Enter") {
              // the field as it opened (a row's 11.5 too) is no change, not its rounding
              if (px !== undefined && value.trim() === String(px)) {
                onSet(px);
                return;
              }
              const size = parsePx(value);
              if (size !== undefined) onSet(size);
            } else if (ev.key === "Escape") {
              onBack();
            }
          }}
          className="h-6 w-[46px] rounded-[5px] bg-surface px-1.5 text-right text-[12px] font-semibold text-ink tabular-nums outline-none ring-[1.5px] ring-ink ring-inset"
        />
        <span aria-hidden="true" className="text-[11px] font-medium text-muted">
          px
        </span>
      </div>
      <span className="whitespace-nowrap text-[10.5px] text-muted">
        8–96 · ↵ sets it · Esc goes back
      </span>
    </div>
  );
};
