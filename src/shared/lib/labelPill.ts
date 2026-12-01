import { joinLines, plainAt, runsWidth, textWidth } from "./textLayout";
import { sizePx, type TextRun, type TextStyle, textRuns } from "./textStyle";

/**
 * An edge label — `LabelPill`: a canvas-coloured patch `rounded-[2px]
 * px-[5px]` under `text-[11px] font-medium`, inherited line-height 1.5, no
 * border (#210 D7). The vector SVG draws it at this size, and the auto layout
 * leaves this much room for it along the line (#202): one measure, so a label
 * never covers the line it names.
 */
export const PILL = {
  fontSize: 11,
  fontWeight: 500,
  padX: 5,
  padY: 0,
  border: 0,
  lineHeight: 16.5,
  /** `rounded-[2px]` */
  radius: 2,
} as const;

/** a label's words as the pill sets them */
export interface PillText {
  /** the whole label's size — the size the patch is set at */
  fontSize: number;
  /** the line's biggest letter, never under `fontSize` — the patch is 1.5 × it tall */
  px: number;
  /** a styled label's runs on its one line (#282); absent for a plain one */
  runs?: TextRun[];
}

/**
 * A label set on one line — a line break shows as a space, as in the
 * canvas's pill. Styled (#282), each letter at its size; a style that only
 * sets the whole label's size is plain text at that size.
 */
export const pillText = (text: string, style?: TextStyle): PillText => {
  const fontSize = sizePx(style?.size, PILL.fontSize);
  if (!style) return { fontSize, px: fontSize };
  const line = joinLines(textRuns(text, style, PILL.fontSize), fontSize);
  const px = Math.max(line.px, fontSize);
  return plainAt([line], fontSize) ? { fontSize, px } : { fontSize, px, runs: line.runs };
};

/** the patch under a label: its words and padding wide, 1.5 × its biggest letter tall (#274 D6) */
export const pillSize = (text: string, style?: TextStyle): { width: number; height: number } => {
  const set = pillText(text, style);
  const words = set.runs ? runsWidth(set.runs) : textWidth(text, set.fontSize);
  const line = style ? (PILL.lineHeight / PILL.fontSize) * set.px : PILL.lineHeight;
  return {
    width: words + (PILL.padX + PILL.border) * 2,
    height: line + (PILL.padY + PILL.border) * 2,
  };
};
