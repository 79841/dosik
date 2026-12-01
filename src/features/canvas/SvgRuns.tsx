import type { TextRun } from "../../shared/lib/textStyle";

/** what a run sets on its `<tspan>` — only what differs from the text drawn around it at `px` */
export const runAttrs = (run: TextRun, px: number) => ({
  ...(run.px !== px ? { fontSize: run.px } : {}),
  ...(run.bold ? { fontWeight: 700 } : {}),
  ...(run.italic ? { fontStyle: "italic" } : {}),
  ...(run.strike ? { textDecoration: "line-through" } : {}),
});

/**
 * A styled text's runs as `<tspan>`s (#282), inside a `<text>` set at `px`.
 * WebKit does not hand a text's baseline down to its tspans, so a text
 * placed by `dominant-baseline` passes it to each run again.
 */
export const SvgRuns = ({
  runs,
  px,
  baseline,
}: {
  runs: TextRun[];
  px: number;
  baseline?: "central" | "middle";
}) => (
  <>
    {runs.map((run, i) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: runs are positional
      <tspan key={i} dominantBaseline={baseline} {...runAttrs(run, px)}>
        {run.text}
      </tspan>
    ))}
  </>
);
