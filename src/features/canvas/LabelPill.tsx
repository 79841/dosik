import type { Point } from "../../shared/lib/edgeGeometry";
import { PILL } from "../../shared/lib/labelPill";
import { THEME_CANVAS_BG } from "../../shared/lib/palette";
import { sizePx, type TextStyle } from "../../shared/lib/textStyle";
import { RichText } from "./RichText";
import { TextEditor } from "./TextEditor";

/** the label's whole size, where it differs from the pill's own 11px (#282) */
const sizeStyle = (style: TextStyle | undefined) => {
  const px = sizePx(style?.size, PILL.fontSize);
  return px === PILL.fontSize ? undefined : { fontSize: px };
};

export interface LabelPillProps {
  point: Point;
  text: string;
  /** the label's sizes and bold / italic / strikethrough (#282) */
  style?: TextStyle;
  color: string;
  editing: boolean;
  draggable?: boolean;
  onStartDrag?: (e: React.PointerEvent) => void;
  onDoubleClick: () => void;
  /** ends the edit with this text and its style (#282) — `null`: nothing to write (Esc, untouched) */
  onCommitText: (text: string | null, style?: TextStyle) => void;
  /** writes this text and keeps editing — Save's request (#219) */
  onWriteText: (text: string, style: TextStyle | undefined) => void;
}

/**
 * The label's inline editor — the shapes' text editor (#282), so a line's
 * label takes the same sizes and bold / italic / strikethrough, and the text
 * bar floats over it. Enter, Tab and a click away end the edit with what is
 * typed, Escape with the old text; Save writes what is typed and leaves it open.
 */
const LabelEditor = ({
  text,
  style,
  color,
  onCommitText,
  onWriteText,
}: Pick<LabelPillProps, "text" | "style" | "color" | "onCommitText" | "onWriteText">) => (
  <TextEditor
    value={text}
    multiline={false}
    styled
    textStyle={style}
    m={PILL.fontSize}
    ariaLabel="Line label"
    className="min-w-28 rounded border border-frame-dash bg-surface px-[5px] text-center text-[11px] font-medium"
    style={{ color, ...sizeStyle(style) }}
    // Esc or untouched writes nothing — never over a label an agent changed meanwhile
    onFinish={(how, value, touched, next) =>
      how === "cancel" || !touched ? onCommitText(null) : onCommitText(value, next)
    }
    onSave={(value, _touched, next) => onWriteText(value, next)}
  />
);

/**
 * Edge label (#210 D7): the text sits on the line in the line's own colour, on
 * a canvas-coloured patch that cuts the line — no box, no border. Double-click
 * to edit inline (the editor keeps a visible box), optionally draggable.
 *
 * Never a Tailwind `ring` or `shadow` here (#138): both are box-shadows, and
 * `html-to-image` in WKWebView drops their border radius, exporting a square
 * block behind the label. `exportSafeChrome.test.ts` guards it.
 */
export const LabelPill = ({
  point,
  text,
  style,
  color,
  editing,
  draggable,
  onStartDrag,
  onDoubleClick,
  onCommitText,
  onWriteText,
}: LabelPillProps) => (
  // z-30: above the z-20 segment grips — the default label spot (t=0.5) can
  // coincide with a grip, which must not steal the label's double-click (#76)
  <div
    // the text bar centres over the label (#282)
    data-label-pill
    className="nodrag nopan absolute z-30"
    style={{
      transform: `translate(-50%, -50%) translate(${point.x}px, ${point.y}px)`,
      pointerEvents: "all",
    }}
    onPointerDown={draggable && !editing ? onStartDrag : undefined}
    onDoubleClick={(e) => {
      e.stopPropagation();
      onDoubleClick();
    }}
  >
    {editing ? (
      <LabelEditor
        text={text}
        style={style}
        color={color}
        onCommitText={onCommitText}
        onWriteText={onWriteText}
      />
    ) : (
      <div
        // a canvas-coloured patch cuts the line under the label — no box (#210 D7)
        className={`rounded-[2px] px-[5px] text-[11px] font-medium ${draggable ? "cursor-move" : ""}`}
        style={{ color, backgroundColor: THEME_CANVAS_BG, ...sizeStyle(style) }}
      >
        <RichText text={text} style={style} m={PILL.fontSize} />
      </div>
    )}
  </div>
);
