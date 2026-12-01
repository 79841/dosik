import {
  CLASS_MEMBER_FONT,
  CLASS_NAME_FONT,
  CLASS_TEXT_PAD,
  CLASS_STEREOTYPE_H,
  type CardRow,
  classLayout,
  splitVisibility,
} from "../../shared/lib/classShape";
import { DECOR } from "../../shared/lib/nodeDecor";
import { sliceRuns } from "../../shared/lib/textLayout";
import type { NodeTextStyles } from "../../shared/lib/textStyle";
import { CORNER_RADIUS } from "./cornerRadius";
import { SvgRuns } from "./SvgRuns";

/** the card's 1px edge sits half a pixel in, so it lands on whole pixels */
const EDGE = 0.5;

interface ClassSvgProps {
  width: number;
  height: number;
  /** the header strip: the node colour's tile */
  fill: string;
  /** the card's body under the strip */
  body: string;
  /** the card's 1px edge and its compartment rules */
  border: string;
  /** the name, on the strip */
  text: string;
  /** member rows, on the body */
  ink: string;
  /** visibility marks */
  muted: string;
  name: string;
  stereotype?: string;
  isAbstract?: boolean;
  attributes?: string[];
  methods?: string[];
  /** the name's and the rows' styles (#282) */
  textStyles?: NodeTextStyles;
  /** the text an editor sits on in the canvas — left undrawn, never two copies (#174, #281) */
  editingPart?: string;
}

/**
 * One member row: the leading visibility mark is quiet, the rest is verbatim.
 * `xml:space` keeps the space after the mark — a rasteriser would drop it.
 * A styled row (#282) draws its runs, the mark's letter keeping its tone.
 */
const MemberRow = ({
  line,
  row,
  styled,
  x,
  ink,
  muted,
}: {
  line: string;
  row: CardRow;
  styled: boolean;
  x: number;
  ink: string;
  muted: string;
}) => {
  const { mark, rest } = splitVisibility(line);
  const y = row.top + row.height / 2;
  if (styled) {
    // the rest starts past the mark and the spaces after it, as `splitVisibility` reads it
    const restAt = line.length - rest.length;
    return (
      <text
        x={x}
        y={y}
        fontSize={CLASS_MEMBER_FONT}
        fill={ink}
        dominantBaseline="central"
        xmlSpace="preserve"
      >
        {mark ? (
          <>
            <tspan fill={muted} dominantBaseline="central">
              <SvgRuns runs={sliceRuns(row.runs, 0, 1)} px={CLASS_MEMBER_FONT} baseline="central" />
            </tspan>
            <tspan dominantBaseline="central"> </tspan>
            <SvgRuns
              runs={sliceRuns(row.runs, restAt, line.length)}
              px={CLASS_MEMBER_FONT}
              baseline="central"
            />
          </>
        ) : (
          <SvgRuns runs={row.runs} px={CLASS_MEMBER_FONT} baseline="central" />
        )}
      </text>
    );
  }
  return (
    // centred on its row as the entity's rows are (`central`) — where the
    // compartment's editor puts each line too (#281). WebKit does not hand
    // the baseline down to a <tspan>, so the parts say it again: without it a
    // member with a visibility mark sat on its alphabetic baseline, 4px above
    // the rows without one.
    <text x={x} y={y} fontSize={11.5} fill={ink} dominantBaseline="central" xmlSpace="preserve">
      {mark ? (
        <>
          <tspan fill={muted} dominantBaseline="central">
            {mark}
          </tspan>
          <tspan dominantBaseline="central"> {rest}</tspan>
        </>
      ) : (
        line
      )}
    </text>
  );
};

/**
 * The top of a card `h` tall filled to `bottom`, its upper corners rounded to
 * the card's — and its lower ones too when the strip is the whole card, or
 * they would stick out past the card's rounded edge (#210).
 */
export const cardHeaderPath = (w: number, bottom: number, h: number): string => {
  const r = CORNER_RADIUS.card;
  const top = `V ${r} Q 0 0 ${r} 0 H ${w - r} Q ${w} 0 ${w} ${r}`;
  if (bottom < h) return `M 0 ${bottom} ${top} V ${bottom} Z`;
  return `M 0 ${h - r} ${top} V ${h - r} Q ${w} ${h} ${w - r} ${h} H ${r} Q 0 ${h} 0 ${h - r} Z`;
};

/**
 * UML classifier as an object card (#210 D13): the name on a strip tinted with
 * the node's colour, then attributes, then methods on the card's body.
 * Empty compartments are not drawn — UML allows omitting them, and an empty
 * strip would read as "no members" instead of "not shown".
 */
export const ClassSvg = ({
  width: w,
  height: h,
  fill,
  body,
  border,
  text,
  ink,
  muted,
  name,
  stereotype,
  isAbstract,
  attributes = [],
  methods = [],
  textStyles,
  editingPart,
}: ClassSvgProps) => {
  const layout = classLayout({ label: name, stereotype, attributes, methods, textStyles });
  const { dividers } = layout;
  const rows = (part: "attributes" | "methods", lines: string[]) =>
    editingPart === part
      ? []
      : lines.map((line, i) => ({ line, row: layout[part][i], key: `${part[0]}${i}` }));
  const nameStyled = textStyles?.label !== undefined;

  return (
    <>
      <rect width={w} height={h} rx={CORNER_RADIUS.card} fill={body} />
      {/* the strip reaches the first rule — a class without members is all strip */}
      <path d={cardHeaderPath(w, dividers[0] ?? h, h)} fill={fill} />
      <rect
        x={EDGE}
        y={EDGE}
        width={w - EDGE * 2}
        height={h - EDGE * 2}
        rx={CORNER_RADIUS.card}
        fill="none"
        stroke={border}
        strokeWidth={1}
      />
      {stereotype && editingPart !== "stereotype" ? (
        <text
          x={CLASS_TEXT_PAD}
          y={CLASS_STEREOTYPE_H / 2 + 6}
          fontSize={10.5}
          fill={text}
          opacity={DECOR.descriptionOpacity}
          textAnchor="start"
          dominantBaseline="middle"
        >
          «{stereotype}»
        </text>
      ) : null}
      <text
        x={CLASS_TEXT_PAD}
        y={layout.nameTop + layout.nameH / 2}
        fontSize={CLASS_NAME_FONT}
        fontWeight={600}
        fontStyle={isAbstract ? "italic" : undefined}
        fill={text}
        textAnchor="start"
        dominantBaseline="middle"
        xmlSpace={nameStyled ? "preserve" : undefined}
      >
        {editingPart === "label" ? (
          ""
        ) : nameStyled ? (
          <SvgRuns runs={layout.name.runs} px={CLASS_NAME_FONT} baseline="middle" />
        ) : (
          name
        )}
      </text>
      {dividers.map((y) => (
        <line key={`d${y}`} x1={0} x2={w} y1={y} y2={y} stroke={border} strokeWidth={1} />
      ))}
      {[
        ...rows("attributes", attributes).map((r) => ({ ...r, styled: !!textStyles?.attributes })),
        ...rows("methods", methods).map((r) => ({ ...r, styled: !!textStyles?.methods })),
      ].map(({ line, row, key, styled }) =>
        row ? (
          <MemberRow
            key={key}
            line={line}
            row={row}
            styled={styled}
            x={CLASS_TEXT_PAD}
            ink={ink}
            muted={muted}
          />
        ) : null,
      )}
    </>
  );
};
