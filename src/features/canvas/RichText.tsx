import { type CSSProperties, Fragment } from "react";

import { sizePx, type TextRun, type TextStyle, textRuns } from "../../shared/lib/textStyle";

/** what a run sets on its span — only what differs from the text drawn around it */
export const runStyle = (run: TextRun, m: number): CSSProperties | undefined => {
  const style: CSSProperties = {};
  if (run.px !== m) style.fontSize = run.px;
  if (run.bold) style.fontWeight = 700;
  if (run.italic) style.fontStyle = "italic";
  if (run.strike) style.textDecoration = "line-through";
  return Object.keys(style).length > 0 ? style : undefined;
};

/**
 * A diagram text with its sizes and bold / italic / strikethrough (#282),
 * from the text's own size `m`, inside a box set at the whole text's size —
 * so a run carries a size only where it differs from that. With no style it
 * is the bare string, exactly as the canvas drew it before.
 */
export const RichText = ({ text, style, m }: { text: string; style?: TextStyle; m: number }) => {
  if (!style) return <>{text}</>;
  const whole = sizePx(style.size, m);
  return (
    <>
      {textRuns(text, style, m).map((line, i) => (
        // lines never reorder: the index is the line
        // biome-ignore lint/suspicious/noArrayIndexKey: lines are positional
        <Fragment key={i}>
          {i > 0 ? "\n" : null}
          {line.runs.map((run, j) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: runs are positional
            <span key={j} style={runStyle(run, whole)}>
              {run.text}
            </span>
          ))}
        </Fragment>
      ))}
    </>
  );
};
