import { Bold, Italic, type LucideIcon, Strikethrough } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { ACCENT_SURFACE, FOCUS_RING } from "../../shared/lib/palette";
import {
  normalizeTextSize,
  TEXT_PX_MAX,
  TEXT_PX_MIN,
  TEXT_STEPS,
} from "../../shared/lib/textStyle";
import { PLAIN_TEXT } from "../../shared/ui/plainText";
import {
  applyWholeEdit,
  markEdit,
  type PreviewBase,
  previewBase,
  previewWholeEdit,
  restorePreview,
  sizeEdit,
  stepEdit,
  type TextRow,
  type WholeMark,
  type WholeText,
  wholeState,
} from "../inspector/wholeTextStyles";

/**
 * The Text popover (#282, `EditBar-Shared` 2–8): a row per text the
 * selection shows, each with S M L XL, a px field and B I S for all of that
 * text; A− A+ in its title step every text. Each press is one undo step.
 * No font to pick — diagram text is IBM Plex Mono.
 */

const STEP_BUTTON = `h-[30px] flex-1 rounded-md px-1 text-[11.5px] font-medium whitespace-nowrap transition-colors ${FOCUS_RING}`;
const MARK_BUTTON = `flex h-[30px] w-7 shrink-0 items-center justify-center rounded-md transition-colors ${FOCUS_RING}`;
const MINI_BUTTON = `h-[22px] min-w-7 rounded-[5px] bg-frame px-1.5 text-[11px] font-semibold text-muted-strong transition-colors hover:bg-selected ${FOCUS_RING}`;

const MARKS: { mark: WholeMark; label: string; Icon: LucideIcon; stroke: number }[] = [
  { mark: "bold", label: "Bold", Icon: Bold, stroke: 2.25 },
  { mark: "italic", label: "Italic", Icon: Italic, stroke: 2 },
  { mark: "strike", label: "Strikethrough", Icon: Strikethrough, stroke: 2 },
];

/** A− A+ at the right of the popover's title: every text one step from its own */
export const TextStepButtons = ({ rows }: { rows: TextRow[] }) => {
  const all = rows.flatMap((row) => row.texts);
  return (
    <div className="flex gap-[3px]">
      <button
        type="button"
        aria-label="Smaller, every text"
        className={MINI_BUTTON}
        onClick={() => applyWholeEdit(stepEdit(all, -1))}
      >
        A−
      </button>
      <button
        type="button"
        aria-label="Larger, every text"
        className={MINI_BUTTON}
        onClick={() => applyWholeEdit(stepEdit(all, 1))}
      >
        A+
      </button>
    </div>
  );
};

export const TextStylesSection = ({ rows }: { rows: TextRow[] }) => (
  <div className="flex flex-col gap-3">
    {rows.map((row) => (
      <TextStyleRow key={row.label} row={row} />
    ))}
  </div>
);

const TextStyleRow = ({ row }: { row: TextRow }) => {
  const state = wholeState(row.texts);
  return (
    <fieldset aria-label={row.label} className="m-0 flex min-w-0 flex-col gap-1 border-0 p-0">
      <div className="flex h-4 items-baseline gap-1.5">
        <span className="text-[11.5px] font-semibold text-ink">{row.label}</span>
        {row.count !== undefined ? (
          <span className="text-[11px] text-muted">· {row.count}</span>
        ) : null}
      </div>
      <div className="flex items-center gap-1.5">
        <fieldset
          aria-label={`${row.label} size`}
          className="m-0 flex min-w-0 flex-1 gap-1 border-0 p-0"
        >
          {TEXT_STEPS.map((step) => (
            <button
              key={step}
              type="button"
              aria-pressed={state.step === step}
              onClick={() => applyWholeEdit(sizeEdit(row.texts, step))}
              className={`${STEP_BUTTON} ${
                state.step === step
                  ? ACCENT_SURFACE
                  : "bg-frame text-muted hover:bg-selected hover:text-muted-strong"
              }`}
            >
              {step}
            </button>
          ))}
        </fieldset>
        <PxField label={row.label} texts={row.texts} px={state.px} />
        <div className="flex gap-[3px]">
          {MARKS.map(({ mark, label, Icon, stroke }) => (
            <button
              key={mark}
              type="button"
              aria-label={label}
              aria-pressed={state[mark]}
              onClick={() => applyWholeEdit(markEdit(row.texts, mark))}
              className={`${MARK_BUTTON} ${
                state[mark] ? "bg-ink text-surface" : "bg-frame text-icon hover:bg-selected"
              }`}
            >
              <Icon size={14} strokeWidth={stroke} aria-hidden="true" />
            </button>
          ))}
        </div>
      </div>
    </fieldset>
  );
};

/** the number typed, or none — an empty or non-numeric field */
const typedPx = (value: string): number | undefined => {
  const n = Number(value.trim());
  return value.trim() !== "" && Number.isFinite(n) ? n : undefined;
};

/**
 * The row's size in px, 8–96. The texts follow as it is typed (shown only,
 * no undo step); Enter or leaving the field keeps the size, brought inside
 * 8–96, as one press; Esc puts the texts back. "—" when they differ.
 */
const PxField = ({
  label,
  texts,
  px,
}: {
  label: string;
  texts: WholeText[];
  px: number | undefined;
}) => {
  const [draft, setDraft] = useState<string | null>(null);
  /**
   * The typing under way: what is typed, and the texts as they were when it
   * began with their shapes and lines — what Esc puts back. A ref, so a blur
   * right after Esc sees it gone.
   */
  const typing = useRef<{ value: string; before: WholeText[]; base: PreviewBase } | null>(null);
  const putBack = () => {
    if (typing.current) restorePreview(typing.current.base);
  };
  const end = () => {
    typing.current = null;
    setDraft(null);
  };
  const keep = () => {
    const now = typing.current;
    if (!now) return;
    const typed = typedPx(now.value);
    const size = typed === undefined ? undefined : normalizeTextSize(typed);
    putBack();
    if (size !== undefined) applyWholeEdit(sizeEdit(now.before, size));
    end();
  };
  // gone mid-typing — the bar went with the selection — it keeps what was
  // typed, as leaving the field does: a shown size must not stay with no step
  const keepOnUnmount = useRef(keep);
  keepOnUnmount.current = keep;
  useEffect(() => () => keepOnUnmount.current(), []);
  return (
    <label className="flex h-[30px] w-[46px] shrink-0 items-center justify-between gap-0.5 rounded-md bg-frame px-[7px] text-[12px] text-ink tabular-nums focus-within:bg-surface focus-within:ring-1 focus-within:ring-focus">
      <input
        {...PLAIN_TEXT}
        type="text"
        inputMode="numeric"
        aria-label={`${label} size in px`}
        value={draft ?? (px === undefined ? "" : String(px))}
        placeholder="—"
        onFocus={(ev) => ev.currentTarget.select()}
        onChange={(ev) => {
          const value = ev.target.value;
          const before = typing.current?.before ?? texts;
          const base = typing.current?.base ?? previewBase(texts);
          typing.current = { value, before, base };
          setDraft(value);
          const typed = typedPx(value);
          // shown only once it is a size; "1" on the way to "14" is not yet
          if (typed !== undefined && typed >= TEXT_PX_MIN && typed <= TEXT_PX_MAX) {
            previewWholeEdit(sizeEdit(before, Math.round(typed)).changes);
          }
        }}
        onBlur={keep}
        onKeyDown={(ev) => {
          if (ev.key === "Enter") {
            ev.currentTarget.blur();
          } else if (ev.key === "Escape") {
            // Esc here takes the typing back, not the popover
            ev.stopPropagation();
            putBack();
            end();
          }
        }}
        className="w-full min-w-0 bg-transparent text-ink outline-none placeholder:text-ink"
      />
      <span aria-hidden="true" className="text-[11px] text-muted">
        px
      </span>
    </label>
  );
};
