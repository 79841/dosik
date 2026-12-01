import { ArrowRight, Search, X } from "lucide-react";
import { useRef, useState } from "react";

import { matchUmlRelation, UML_RELATION_STYLE, UML_RELATIONS } from "../../shared/lib/classShape";
import { useCommitDrafts } from "../../shared/lib/commitDrafts";
import {
  DEFAULT_EDGE_WIDTH,
  effectiveMarkerEnd,
  effectiveMarkerStart,
} from "../../shared/lib/edgeUtils";
import { ERD_RELATION_STYLE, ERD_RELATIONS, matchErdRelation } from "../../shared/lib/entityShape";
import { ICON_LABELS, isIconId, matchIcons } from "../../shared/lib/iconIds";
import { IconGlyph } from "../../shared/lib/icons";
import {
  ACCENT_SOFT,
  ACCENT_SURFACE,
  DEFAULT_NODE_SIZE,
  FOCUS_FIELD,
  FOCUS_RING,
  FOCUS_RING_INSET,
  PALETTE_COLORS,
  swatchStyle,
  TEXT_MUTED,
} from "../../shared/lib/palette";
import { keyshortcuts, shortcutLabel } from "../../shared/lib/shortcutLabel";
import { useDiagramStore } from "../../shared/lib/store";
import { visibleDestroyY } from "../../shared/lib/store/opValidation";
import type {
  EdgePathStyle,
  EdgeVariant,
  FragmentKind,
  MarkerShape,
  MarkerSize,
  PaletteColor,
} from "../../shared/lib/types";
import {
  FRAGMENT_KINDS,
  MAX_FRAGMENT_BRANCHES,
  MIN_FRAGMENT_BRANCHES,
} from "../../shared/lib/types";
import { PREVIEW_COLOR } from "../palette/ShapePreview";
import type { SelectionEditing } from "../inspector/useSelectionEditing";
import { PLAIN_TEXT } from "../../shared/ui/plainText";

/**
 * What the edit bar's popovers hold (#159) — the old inspector's sections,
 * one component each, editing the whole selection through
 * `useSelectionEditing`. Numbers commit on blur; the image's alt text, the
 * one text field left, writes as it is typed. Every drawn text is typed on
 * the canvas (#281).
 */

const FIELD = `w-full rounded-md bg-frame px-3 py-1.5 text-[12.5px] text-ink ${FOCUS_FIELD}`;
const SELECT = `w-full rounded-md bg-frame px-2 py-1.5 text-[12.5px] text-ink ${FOCUS_RING}`;
const SOFT_BUTTON = `whitespace-nowrap rounded-md bg-frame px-2 py-1.5 text-[12px] text-muted-strong hover:bg-selected disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-frame ${FOCUS_RING}`;
const HINT = `text-[11px] leading-snug ${TEXT_MUTED}`;

/**
 * Numeric field that only writes to the store on blur/Enter.
 *
 * Writing per keystroke fights the controlled value: an intermediate "1" of
 * "120" gets clamped to the line, the field rewrites itself to the clamped
 * number, and the next keystroke appends to *that*. Holding a local draft
 * while focused also keeps one edit to one undo frame.
 */
export const CommitOnBlurNumber = ({
  value,
  label,
  onCommit,
}: {
  value: number;
  label: string;
  onCommit: (next: number) => void;
}) => {
  const [draft, setDraft] = useState<string | null>(null);
  /** the draft Save wrote while the field stayed open — the blur after it has nothing new */
  const written = useRef<string | null>(null);
  const commit = (): void => {
    if (draft !== null && draft !== "" && draft !== written.current) onCommit(Number(draft));
    written.current = null;
    setDraft(null);
  };
  // Save (⌘S) takes the number typed so far; the field keeps it (#219)
  useCommitDrafts(draft !== null, () => {
    if (draft === null || draft === "" || draft === written.current) return;
    onCommit(Number(draft));
    written.current = draft;
  });
  return (
    <input
      type="number"
      className={`w-16 rounded-md bg-frame px-2 py-1 text-[13px] text-ink ${FOCUS_FIELD}`}
      value={draft ?? Math.round(value)}
      aria-label={label}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          setDraft(null);
          written.current = null;
          // Escape here cancels the typing, not the popover: closing would
          // blur the field and commit the very draft being thrown away
          e.stopPropagation();
        }
      }}
    />
  );
};

export const SectionLabel = ({ children, flush }: { children: string; flush?: boolean }) => (
  <p
    className={`${flush ? "" : "mb-1.5 "}text-[11px] font-semibold uppercase tracking-wide ${TEXT_MUTED}`}
  >
    {children}
  </p>
);

export const SegmentedRow = <T extends string>({
  options,
  value,
  onChange,
}: {
  options: { id: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) => (
  <div className="flex flex-1 gap-1">
    {options.map((opt) => (
      <button
        key={opt.id}
        type="button"
        onClick={() => onChange(opt.id)}
        className={`flex-1 rounded-md px-1 py-1.5 text-[11.5px] font-medium transition-colors ${
          value === opt.id
            ? ACCENT_SURFACE
            : `bg-frame ${TEXT_MUTED} hover:bg-selected hover:text-muted-strong`
        }`}
      >
        {opt.label}
      </button>
    ))}
  </div>
);

export const MARKER_OPTIONS: { id: MarkerShape; label: string }[] = [
  { id: "none", label: "None" },
  { id: "arrow", label: "Arrow ▶" },
  { id: "open", label: "Open ›" },
  { id: "circle", label: "Circle ●" },
  { id: "diamond", label: "Diamond ◆" },
  { id: "bar", label: "Bar |" },
  { id: "many", label: "Crow's foot" },
  { id: "triangle", label: "Triangle △" },
  { id: "diamond-open", label: "Diamond ◇" },
  { id: "one", label: "ERD one ‖" },
  { id: "zero-one", label: "ERD zero or one" },
  { id: "one-many", label: "ERD one or many" },
  { id: "zero-many", label: "ERD zero or many" },
];

export const ColorSwatches = ({
  selected,
  withDefault,
  onPick,
}: {
  selected: PaletteColor | undefined;
  withDefault?: boolean;
  onPick: (color: PaletteColor | undefined) => void;
}) => (
  <div className="flex flex-wrap gap-1.5">
    {withDefault ? (
      <button
        type="button"
        title="Default"
        onClick={() => onPick(undefined)}
        className="h-6 w-6 rounded-full transition-transform hover:scale-110"
        style={swatchStyle(undefined, selected === undefined)}
      />
    ) : null}
    {PALETTE_COLORS.map((color) => (
      <button
        key={color}
        type="button"
        title={color}
        onClick={() => onPick(color)}
        className="h-6 w-6 rounded-full transition-transform hover:scale-110"
        style={swatchStyle(color, selected === color)}
      />
    ))}
  </div>
);

type E = SelectionEditing;
type UpdateNodeData = (id: string, patch: Record<string, unknown>) => void;

// ── shapes ───────────────────────────────────────────────────────────────────

/** the shapes' colour — none ringed when they differ; a pick colours them all */
export const NodeColorSection = ({ e }: { e: E }) => (
  <ColorSwatches selected={e.sharedColor} onPick={(c) => c && e.setNodeColor(c)} />
);

/**
 * An image's alt text — the one text a shape has that is not drawn, so the
 * one written here (#159 D3). Every drawn text is typed where it is drawn,
 * on the canvas (#281).
 */
export const TextSection = ({ e, update }: { e: E; update: UpdateNodeData }) => {
  const node = e.firstNode;
  if (node?.data.shape !== "image") return null;
  return (
    <div className="flex flex-col gap-1.5">
      <input
        {...PLAIN_TEXT}
        aria-label="Alt text"
        className={FIELD}
        value={node.data.label}
        placeholder="Describe the picture"
        onChange={(ev) => update(node.id, { label: ev.target.value })}
      />
      <p className={HINT}>Not drawn — used in Markdown and Mermaid exports.</p>
    </div>
  );
};

/** one cell of the glyph grid — a glyph alone; its name on hover (#281) */
const ICON_CELL = `flex h-8 w-8 items-center justify-center rounded-md transition-colors ${FOCUS_RING_INSET}`;
const iconCellState = (picked: boolean) =>
  picked ? `${ACCENT_SOFT} ring-1 ring-primary` : "hover:bg-hover";
/** seven 32px cells to a row, six rows in sight (the rest scrolls) — the picker's grid */
const ICON_COLUMNS = 7;
/** the search field's 1px ring while its input has the focus — `FOCUS_FIELD` on the wrapper */
const FIELD_FOCUS_WITHIN = "focus-within:ring-1 focus-within:ring-focus";
const ICON_GRID_HEIGHT = 6 * 32 + 5 * 2;

/**
 * The icon of an icon node or a box (#281): a search field first, then the
 * left rail's glyphs as icons alone, seven to a row — the one in use marked
 * (a search marks none). A name shows over its cell on hover or keyboard
 * focus, drawn outside the scrolling grid so the top row's is not cut.
 * Nothing found shows an empty state. Esc clears the word first; ↓ goes into
 * the grid, the arrows move and Enter picks. Remove sits in the popover's
 * title (`EditBar`), never as a cell.
 */
export const IconSection = ({ e, update }: { e: E; update: UpdateNodeData }) => {
  // offered for one shape only (#281)
  const node = e.soleShape;
  const [query, setQuery] = useState("");
  const [tip, setTip] = useState<{ label: string; x: number; y: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const grid = useRef<HTMLFieldSetElement>(null);
  if (!node) return null;
  const current = node.data.icon ? String(node.data.icon) : null;
  const matches = matchIcons(query);
  // the picked cell again is no edit — it must not leave an empty undo step
  const pick = (icon: string) => {
    if (icon !== (current ?? "")) update(node.id, { icon });
  };
  const showTip = (label: string, cell: HTMLElement) => {
    const outer = box.current?.getBoundingClientRect();
    const r = cell.getBoundingClientRect();
    if (!outer) return;
    setTip({ label, x: r.left - outer.left + r.width / 2, y: r.top - outer.top - 6 });
  };
  /** one cell of the grid — its name shows above it while pointed at or focused */
  const cell = (
    key: string,
    icon: string,
    label: string,
    pressed: boolean,
    onClick?: () => void,
  ) => (
    <button
      key={key}
      type="button"
      data-icon-cell
      aria-label={label}
      aria-pressed={pressed}
      onClick={onClick}
      onMouseEnter={(ev) => showTip(label, ev.currentTarget)}
      onMouseLeave={() => setTip(null)}
      onFocus={(ev) => showTip(label, ev.currentTarget)}
      onBlur={() => setTip(null)}
      className={`${ICON_CELL} ${iconCellState(pressed)}`}
    >
      <svg width={20} height={20} aria-hidden="true">
        <IconGlyph icon={icon} size={20} color={PREVIEW_COLOR.stroke} />
      </svg>
    </button>
  );
  const cellsOf = () => [
    ...(grid.current?.querySelectorAll<HTMLButtonElement>("[data-icon-cell]") ?? []),
  ];
  const onGridKey = (ev: React.KeyboardEvent<HTMLFieldSetElement>) => {
    const list = cellsOf();
    const at = list.indexOf(ev.target as HTMLButtonElement);
    if (at < 0) return;
    // Esc clears a word first here too, back in the search field
    if (ev.key === "Escape" && query) {
      ev.stopPropagation();
      setQuery("");
      field.current?.focus();
      return;
    }
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: ICON_COLUMNS, ArrowUp: -ICON_COLUMNS }[
      ev.key
    ];
    if (step === undefined) return;
    ev.preventDefault();
    const next = at + step;
    if (next < 0) field.current?.focus();
    else list[Math.min(next, list.length - 1)]?.focus();
  };
  return (
    <div ref={box} className="relative flex flex-col gap-2">
      <label
        className={`flex h-8 items-center gap-1.5 rounded-md bg-frame px-2.5 text-[12.5px] ${FIELD_FOCUS_WITHIN}`}
      >
        <Search size={14} strokeWidth={2} aria-hidden="true" className={TEXT_MUTED} />
        <input
          {...PLAIN_TEXT}
          ref={field}
          type="search"
          aria-label="Search icons"
          placeholder="Search icons"
          // the picker opens to be searched (#281)
          autoFocus
          value={query}
          onChange={(ev) => {
            setQuery(ev.target.value);
            setTip(null);
          }}
          onKeyDown={(ev) => {
            if (ev.key === "Escape" && query) {
              // the first Esc clears the word; the next one closes the popover
              ev.stopPropagation();
              setQuery("");
            } else if (ev.key === "ArrowDown") {
              ev.preventDefault();
              cellsOf()[0]?.focus();
            }
          }}
          // the webview's own clear button is not in the design — Esc and Clear search do that
          className="min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
        />
      </label>
      {matches.length === 0 ? (
        <div className="flex flex-col items-center gap-1.5 pt-4 pb-2.5 text-center">
          <Search size={28} strokeWidth={1.5} aria-hidden="true" className="text-line-strong" />
          <p className="text-[12px] text-muted-strong">No icons match “{query.trim()}”</p>
          <button
            type="button"
            className={`rounded-md px-1.5 py-0.5 text-[11.5px] font-medium text-ink hover:bg-hover ${FOCUS_RING}`}
            onClick={() => {
              setQuery("");
              field.current?.focus();
            }}
          >
            Clear search
          </button>
        </div>
      ) : (
        <div
          className="overflow-y-auto"
          style={{ maxHeight: ICON_GRID_HEIGHT }}
          // a cell the keyboard moved to scrolls the grid: its name follows it
          onScroll={() => {
            const active = document.activeElement;
            if (active instanceof HTMLElement && active.hasAttribute("data-icon-cell")) {
              showTip(active.getAttribute("aria-label") ?? "", active);
            } else {
              setTip(null);
            }
          }}
        >
          <fieldset
            ref={grid}
            aria-label="Icons"
            className="m-0 grid min-w-0 grid-cols-7 gap-0.5 border-0 p-0"
            onKeyDown={onGridKey}
          >
            {/* an id this build does not know — kept in view so nothing is lost */}
            {!query && current !== null && !isIconId(current)
              ? cell("unknown", current, `Unknown (${current})`, true)
              : null}
            {matches.map((id) =>
              cell(id, id, ICON_LABELS[id], !query && current === id, () => pick(id)),
            )}
          </fieldset>
        </div>
      )}
      {tip ? (
        <span
          role="tooltip"
          className="pointer-events-none absolute z-10 flex h-[22px] -translate-x-1/2 -translate-y-full items-center whitespace-nowrap rounded-(--radius-control) bg-ink-surface px-[7px] text-[11px] font-medium text-surface"
          style={{ left: tip.x, top: tip.y }}
        >
          {tip.label}
        </span>
      ) : null}
    </div>
  );
};

/**
 * Whether a class is abstract (#281). Its stereotype and members are typed on
 * the class itself — the stereotype from the bar's Stereotype button.
 */
export const ClassSection = ({ e, update }: { e: E; update: UpdateNodeData }) => {
  const node = e.soleClass;
  if (!node) return null;
  return (
    <label className="flex items-center gap-2 text-[12px] text-muted-strong">
      <input
        type="checkbox"
        aria-label="Abstract"
        className="h-3.5 w-3.5 accent-primary"
        checked={node.data.isAbstract === true}
        onChange={(ev) => update(node.id, { isAbstract: ev.target.checked })}
      />
      Abstract
    </label>
  );
};

/** activation bars and the destroy marker — everything on one lifeline's line */
export const LifelineSection = ({ e }: { e: E }) => {
  const node = e.soleLifeline;
  if (!node) return null;
  const height = node.height ?? DEFAULT_NODE_SIZE.lifeline.height;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        {(node.data.activations ?? []).map((a, i) => (
          <div
            // spans can repeat while editing — index keeps rows stable
            // biome-ignore lint/suspicious/noArrayIndexKey: rows are positional edits
            key={i}
            className="flex items-center gap-1.5"
          >
            <CommitOnBlurNumber
              value={a.y0}
              label={`Activation ${i + 1} start`}
              onCommit={(v) => e.setActivationEnd(node.id, i, "y0", v)}
            />
            <ArrowRight size={12} aria-hidden="true" className={TEXT_MUTED} />
            <CommitOnBlurNumber
              value={a.y1}
              label={`Activation ${i + 1} end`}
              onCommit={(v) => e.setActivationEnd(node.id, i, "y1", v)}
            />
            <button
              type="button"
              className={`ml-auto rounded-md px-2 py-1 text-[12px] ${TEXT_MUTED} hover:bg-hover hover:text-danger`}
              onClick={() => e.removeActivation(node.id, i)}
              aria-label={`Remove activation ${i + 1}`}
            >
              <X size={13} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
        ))}
        <p className={HINT}>y offsets from the lifeline top (header is 0–40)</p>
      </div>
      <div className="border-t border-line pt-3">
        <SectionLabel>Destroy</SectionLabel>
        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            id="destroy-toggle"
            aria-label="Destroy marker"
            className="h-3.5 w-3.5 accent-primary"
            checked={node.data.destroyY !== undefined}
            onChange={(ev) =>
              e.setDestroyY(
                node.id,
                // three quarters down — a destroy usually ends the object well
                // after it has done some work
                ev.target.checked ? Math.round(height * 0.75) : null,
              )
            }
          />
          <label htmlFor="destroy-toggle" className="text-[13px] text-muted-strong">
            X marker
          </label>
          {node.data.destroyY !== undefined ? (
            <CommitOnBlurNumber
              value={node.data.destroyY}
              label="Destroy y"
              onCommit={(v) => e.setDestroyY(node.id, v)}
            />
          ) : null}
        </div>
        {/* the value is kept when the lifeline is shrunk past it (so growing it
            back restores the marker) — say why nothing is drawn */}
        {node.data.destroyY !== undefined &&
        visibleDestroyY(node.data.destroyY, height) === null ? (
          <p className={`mt-1 ${HINT}`}>
            Outside the line — not drawn until the lifeline covers this y
          </p>
        ) : null}
      </div>
    </div>
  );
};

export const FrameSection = ({ e, update }: { e: E; update: UpdateNodeData }) => {
  const node = e.soleFragment;
  if (!node) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <select
        className={SELECT}
        value={node.data.fragmentKind ?? "alt"}
        aria-label="Fragment kind"
        onChange={(ev) => update(node.id, { fragmentKind: ev.target.value as FragmentKind })}
      >
        {FRAGMENT_KINDS.map((k) => (
          <option key={k} value={k}>
            {k}
          </option>
        ))}
      </select>
      {(node.data.fragmentKind ?? "alt") === "alt" ? (
        <label className="flex items-center gap-2 text-[13px] text-muted-strong">
          Branches
          <select
            className={`rounded-md bg-frame px-2 py-1 text-[13px] text-ink ${FOCUS_RING}`}
            value={node.data.branches ?? MIN_FRAGMENT_BRANCHES}
            aria-label="Branches"
            onChange={(ev) => update(node.id, { branches: Number(ev.target.value) })}
          >
            {Array.from(
              { length: MAX_FRAGMENT_BRANCHES - MIN_FRAGMENT_BRANCHES + 1 },
              (_, i) => MIN_FRAGMENT_BRANCHES + i,
            ).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      ) : null}
    </div>
  );
};

/**
 * Arrange (#281): the order, the grouping and — two or more lifelines picked —
 * the alignment, in one popover. A press acts at once and the popover stays.
 */
export const ArrangeSection = ({
  e,
  groupable,
  ungroupable,
}: {
  e: E;
  groupable: boolean;
  ungroupable: boolean;
}) => (
  <div className="flex flex-col gap-1.5">
    <div className="flex gap-1.5">
      <button type="button" className={`flex-1 ${SOFT_BUTTON}`} onClick={() => e.setNodeZ("front")}>
        Bring to front
      </button>
      <button type="button" className={`flex-1 ${SOFT_BUTTON}`} onClick={() => e.setNodeZ("back")}>
        Send to back
      </button>
    </div>
    <div className="flex gap-1.5">
      <button
        type="button"
        className={`flex-1 ${SOFT_BUTTON}`}
        disabled={!groupable}
        aria-keyshortcuts={keyshortcuts("G")}
        onClick={() => useDiagramStore.getState().groupSelection()}
      >
        Group{" "}
        <span aria-hidden="true" className={TEXT_MUTED}>
          {shortcutLabel("G")}
        </span>
      </button>
      <button
        type="button"
        className={`flex-1 ${SOFT_BUTTON}`}
        disabled={!ungroupable}
        aria-keyshortcuts={keyshortcuts("G", undefined, { shift: true })}
        onClick={() => useDiagramStore.getState().ungroupSelection()}
      >
        Ungroup{" "}
        <span aria-hidden="true" className={TEXT_MUTED}>
          {shortcutLabel("G", undefined, { shift: true })}
        </span>
      </button>
    </div>
    {e.selectedLifelines.length >= 2 ? (
      <>
        <SectionLabel flush>Align</SectionLabel>
        <AlignRow e={e} />
      </>
    ) : null}
  </div>
);

const AlignRow = ({ e }: { e: E }) => (
  <div className="flex gap-1.5">
    <button
      type="button"
      className={`flex-1 ${SOFT_BUTTON}`}
      onClick={() => e.alignLifelines("tops")}
    >
      Align tops
    </button>
    <button
      type="button"
      className={`flex-1 ${SOFT_BUTTON}`}
      onClick={() => e.alignLifelines("distribute")}
      disabled={e.selectedLifelines.length < 3}
      title={e.selectedLifelines.length < 3 ? "Select 3 or more lifelines" : undefined}
    >
      Distribute
    </button>
  </div>
);

// ── lines ────────────────────────────────────────────────────────────────────

export const EdgeColorSection = ({ e }: { e: E }) => (
  <ColorSwatches
    selected={e.firstEdge?.data?.color}
    withDefault
    onPick={(color) => e.patchEdges({ color })}
  />
);

export const LabelsSection = ({ e }: { e: E }) => {
  const data = e.firstEdge?.data;
  return (
    <div className="flex flex-col gap-1.5">
      <input
        {...PLAIN_TEXT}
        aria-label="Center label"
        className={FIELD}
        value={data?.label ?? ""}
        placeholder="Center label"
        onChange={(ev) => e.patchEdges({ label: ev.target.value || undefined })}
      />
      <div className="flex gap-1.5">
        <input
          {...PLAIN_TEXT}
          aria-label="Start label"
          className={FIELD}
          value={data?.labelStart ?? ""}
          placeholder="Start (e.g. 1)"
          onChange={(ev) => e.patchEdges({ labelStart: ev.target.value || undefined })}
        />
        <input
          {...PLAIN_TEXT}
          aria-label="End label"
          className={FIELD}
          value={data?.labelEnd ?? ""}
          placeholder="End (e.g. N)"
          onChange={(ev) => e.patchEdges({ labelEnd: ev.target.value || undefined })}
        />
      </div>
    </div>
  );
};

export const PathSection = ({ e }: { e: E }) => (
  <SegmentedRow<EdgePathStyle>
    options={[
      { id: "orthogonal", label: "Elbow" },
      { id: "straight", label: "Straight" },
      { id: "curved", label: "Curved" },
    ]}
    value={e.firstEdge?.data?.pathStyle ?? "orthogonal"}
    onChange={(pathStyle) => e.patchEdges({ pathStyle })}
  />
);

/** line width presets — Normal is the default a new line gets */
const EDGE_WIDTHS = [
  { value: 1, label: "Thin (1px)" },
  { value: DEFAULT_EDGE_WIDTH, label: `Normal (${DEFAULT_EDGE_WIDTH}px)` },
  { value: 2.5, label: "Bold (2.5px)" },
  { value: 4, label: "Heavy (4px)" },
] as const;

export const LineSection = ({ e }: { e: E }) => {
  const data = e.firstEdge?.data;
  const width: number = data?.width ?? DEFAULT_EDGE_WIDTH;
  return (
    <div className="flex flex-col gap-1.5">
      <SegmentedRow<EdgeVariant>
        options={[
          { id: "solid", label: "──" },
          { id: "dashed", label: "– –" },
          { id: "dotted", label: "···" },
          { id: "dashdot", label: "–·–" },
        ]}
        value={data?.variant ?? "solid"}
        onChange={(variant) => e.patchEdges({ variant })}
      />
      <div className="flex items-center gap-1.5">
        <select
          aria-label="Line width"
          className={`flex-1 ${SELECT}`}
          value={String(width)}
          onChange={(ev) => e.patchEdges({ width: Number(ev.target.value) })}
        >
          {EDGE_WIDTHS.map((w) => (
            <option key={w.value} value={String(w.value)}>
              {w.label}
            </option>
          ))}
          {/* a width set before the presets changed still shows as itself */}
          {EDGE_WIDTHS.some((w) => w.value === width) ? null : (
            <option value={String(width)}>{`Custom (${width}px)`}</option>
          )}
        </select>
        <button
          type="button"
          title="Flow animation"
          aria-pressed={data?.animated ?? false}
          onClick={() => e.patchEdges({ animated: !(data?.animated ?? false) })}
          className={`rounded-md px-2.5 py-1.5 text-[11.5px] font-medium transition-colors ${
            data?.animated
              ? ACCENT_SURFACE
              : `bg-frame ${TEXT_MUTED} hover:bg-selected hover:text-muted-strong`
          }`}
        >
          Flow
        </button>
      </div>
      <label className={`flex items-center gap-2 text-[11.5px] ${TEXT_MUTED}`}>
        Opacity
        <input
          type="range"
          min={0.2}
          max={1}
          step={0.1}
          value={data?.opacity ?? 1}
          onChange={(ev) => e.patchEdges({ opacity: Number(ev.target.value) })}
          className="flex-1 accent-primary"
        />
      </label>
    </div>
  );
};

export const EndsSection = ({ e }: { e: E }) => {
  const data = e.firstEdge?.data;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-1.5">
        <span className={`w-9 text-[11px] ${TEXT_MUTED}`}>Start</span>
        <select
          aria-label="Start arrowhead"
          className={`flex-1 ${SELECT}`}
          value={effectiveMarkerStart(data)}
          onChange={(ev) => e.patchEdges({ markerStart: ev.target.value as MarkerShape })}
        >
          {MARKER_OPTIONS.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
      </div>
      <div className="flex items-center gap-1.5">
        <span className={`w-9 text-[11px] ${TEXT_MUTED}`}>End</span>
        <select
          aria-label="End arrowhead"
          className={`flex-1 ${SELECT}`}
          value={effectiveMarkerEnd(data)}
          onChange={(ev) =>
            e.patchEdges({
              markerEnd: ev.target.value as MarkerShape,
              arrow: ev.target.value !== "none",
            })
          }
        >
          {MARKER_OPTIONS.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
      </div>
      <div className="flex items-center gap-1.5">
        <span className={`w-9 text-[11px] ${TEXT_MUTED}`}>Size</span>
        <SegmentedRow<MarkerSize>
          options={[
            { id: "sm", label: "S" },
            { id: "md", label: "M" },
            { id: "lg", label: "L" },
          ]}
          value={data?.markerSize ?? "md"}
          onChange={(markerSize) => e.patchEdges({ markerSize })}
        />
      </div>
    </div>
  );
};

const PresetGrid = <T extends string>({
  presets,
  activeId,
  onPick,
}: {
  presets: readonly { id: T; label: string; hint: string }[];
  activeId: (id: T) => boolean;
  onPick: (id: T) => void;
}) => (
  <div className="grid grid-cols-2 gap-1">
    {presets.map((rel) => (
      <button
        key={rel.id}
        type="button"
        title={rel.hint}
        aria-pressed={activeId(rel.id)}
        onClick={() => onPick(rel.id)}
        className={`rounded-md px-2 py-1.5 text-left text-[11.5px] transition-colors ${
          activeId(rel.id)
            ? `${ACCENT_SOFT} ring-1 ring-primary`
            : "bg-frame text-muted-strong hover:bg-selected"
        }`}
      >
        {rel.label}
      </button>
    ))}
  </div>
);

/** UML presets always; the ERD ones too when every selected line joins two entities */
export const RelationSection = ({ e }: { e: E }) => (
  <div className="flex flex-col gap-3">
    {e.erdEdges ? (
      <div>
        <SectionLabel>ERD relation</SectionLabel>
        <PresetGrid
          presets={ERD_RELATIONS}
          activeId={(id) =>
            e.selectedEdges.every((edge) => matchErdRelation(edge.data ?? {}) === id)
          }
          onPick={(id) => e.patchEdges(ERD_RELATION_STYLE[id])}
        />
        <p className={`mt-1 ${HINT}`}>
          Draw from the "one" side. Use Reverse if you drew it the other way.
        </p>
      </div>
    ) : null}
    <div>
      <SectionLabel>UML relation</SectionLabel>
      <PresetGrid
        presets={UML_RELATIONS}
        activeId={(id) => e.selectedEdges.every((edge) => matchUmlRelation(edge.data ?? {}) === id)}
        onPick={(id) => e.patchEdges(UML_RELATION_STYLE[id])}
      />
      <p className={`mt-1 ${HINT}`}>
        Aggregation and composition put the diamond on the whole end — use Reverse if you drew it
        the other way.
      </p>
    </div>
  </div>
);

/** the swatch the Color buttons show: the selection's own colour */
export const ColorDot = ({
  color,
  mixed = false,
}: {
  color: PaletteColor | undefined;
  /** the picked shapes differ: a grey dot, no colour named (#281) */
  mixed?: boolean;
}) =>
  mixed ? (
    <span
      aria-hidden="true"
      data-mixed
      className="block h-4 w-4 rounded-full border-[1.5px] border-frame-dash bg-tile-mono"
    />
  ) : (
    <span
      aria-hidden="true"
      className="block h-4 w-4 rounded-full"
      style={swatchStyle(color, false)}
    />
  );
