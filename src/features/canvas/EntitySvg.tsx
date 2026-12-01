import {
  ENTITY_COLUMN_FONT,
  ENTITY_KEY_FONT,
  ENTITY_NAME_FONT,
  ENTITY_TEXT_PAD,
  entityKeyGutter,
  entityLayout,
} from "../../shared/lib/entityShape";
import type { NodeTextStyles } from "../../shared/lib/textStyle";
import { cardHeaderPath } from "./ClassSvg";
import { CORNER_RADIUS } from "./cornerRadius";
import { SvgRuns } from "./SvgRuns";

/** the card's 1px edge sits half a pixel in, so it lands on whole pixels */
const EDGE = 0.5;

/**
 * An ERD entity (#5) as an object card (#210 D13): the name on a strip tinted
 * with the node's colour, then one row per column on the card's body — the key
 * in a quiet left gutter, the name, the type right-aligned. Pure — sizes and
 * colours in, SVG out — so the canvas and the windowless SVG export draw it
 * with this same component.
 */
export const EntitySvg = ({
  width: w,
  height: h,
  fill,
  body,
  border,
  text,
  ink,
  muted,
  name,
  columns,
  textStyles,
  editingPart,
}: {
  width: number;
  height: number;
  /** the header strip: the node colour's tile */
  fill: string;
  /** the card's body under the strip */
  body: string;
  /** the card's 1px edge and the rule under the strip */
  border: string;
  /** the name, on the strip */
  text: string;
  /** column names, on the body */
  ink: string;
  /** keys and types */
  muted: string;
  name: string;
  columns?: string[];
  /** the name's and the rows' styles (#282) */
  textStyles?: NodeTextStyles;
  /** the text an editor sits on in the canvas — left undrawn, never two copies (#174, #281) */
  editingPart?: string;
}) => {
  const layout = entityLayout({ label: name, columns, textStyles });
  const rows = layout.rows;
  const header = Math.min(layout.headerH, h);
  const gutter = entityKeyGutter(columns);
  const nameStyled = textStyles?.label !== undefined;
  const rowsStyled = textStyles?.columns !== undefined;
  return (
    <>
      <rect width={w} height={h} rx={CORNER_RADIUS.card} fill={body} />
      <path d={cardHeaderPath(w, header, h)} fill={fill} />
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
      {rows.length > 0 ? (
        <line x1={0} x2={w} y1={header} y2={header} stroke={border} strokeWidth={1} />
      ) : null}
      <text
        x={ENTITY_TEXT_PAD}
        y={header / 2}
        textAnchor="start"
        dominantBaseline="central"
        fontSize={ENTITY_NAME_FONT}
        fontWeight={600}
        fill={text}
        xmlSpace={nameStyled ? "preserve" : undefined}
      >
        {editingPart === "label" ? (
          ""
        ) : nameStyled ? (
          <SvgRuns runs={layout.name.runs} px={ENTITY_NAME_FONT} baseline="central" />
        ) : (
          name
        )}
      </text>
      {(editingPart === "columns" ? [] : rows).map(({ column: row, ...styled }, index) => {
        const cy = styled.top + styled.height / 2;
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: rows are positional
          <g key={index}>
            {row.keys.length > 0 ? (
              <text
                x={ENTITY_TEXT_PAD}
                y={cy}
                dominantBaseline="central"
                fontSize={ENTITY_KEY_FONT}
                fontWeight={600}
                fill={muted}
              >
                {row.keys.join(",")}
              </text>
            ) : null}
            <text
              x={gutter}
              y={cy}
              dominantBaseline="central"
              fontSize={ENTITY_COLUMN_FONT}
              fontWeight={row.keys.includes("PK") ? 600 : 400}
              fill={ink}
              xmlSpace={rowsStyled ? "preserve" : undefined}
            >
              {rowsStyled ? (
                <SvgRuns runs={styled.name} px={ENTITY_COLUMN_FONT} baseline="central" />
              ) : (
                row.name
              )}
            </text>
            {row.type ? (
              <text
                x={w - ENTITY_TEXT_PAD}
                y={cy}
                textAnchor="end"
                dominantBaseline="central"
                fontSize={ENTITY_COLUMN_FONT}
                fill={muted}
                xmlSpace={rowsStyled ? "preserve" : undefined}
              >
                {rowsStyled ? (
                  <SvgRuns runs={styled.type} px={ENTITY_COLUMN_FONT} baseline="central" />
                ) : (
                  row.type
                )}
              </text>
            ) : null}
          </g>
        );
      })}
    </>
  );
};
