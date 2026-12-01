import { describe, expect, it } from "vitest";

import {
  advance,
  ellipsize,
  ellipsizeRuns,
  joinLines,
  plainAt,
  runsText,
  runsWidth,
  sliceRuns,
  textWidth,
  wrapRuns,
  wrapText,
} from "../textLayout";
import { textRuns } from "../textStyle";

/**
 * Rules for laying out labels without a window (#148). Widths were measured in a browser with the app font:
 * IBM Plex Mono Latin 0.6em (monospace), Hangul/Han/Kana 0.865em via a fallback font, emoji 1em.
 */
describe("textWidth", () => {
  it("Latin is monospace at 0.6em", () => {
    expect(textWidth("SQL", 11)).toBeCloseTo(3 * 11 * 0.6);
    expect(advance("A")).toBe(0.6);
    expect(advance(" ")).toBe(0.6);
  });

  it("Hangul, Han and Kana are 0.865em — drawn with a fallback font", () => {
    expect(advance("결")).toBe(0.865);
    expect(advance("漢")).toBe(0.865);
    expect(advance("カ")).toBe(0.865);
    expect(textWidth("결제A", 13)).toBeCloseTo(13 * (0.865 * 2 + 0.6));
  });

  it("emoji are 1em and a surrogate pair counts as one character", () => {
    expect(textWidth("😀", 10)).toBeCloseTo(10);
  });

  it("a ZWJ sequence or VS16 is one character — counting per code point would widen it (#152)", () => {
    expect(textWidth("👨‍👩‍👧", 10)).toBeCloseTo(10);
    expect(textWidth("❤️", 10)).toBeCloseTo(10);
    expect(textWidth("a❤️b", 10)).toBeCloseTo(10 * (0.6 + 1 + 0.6));
  });
});

describe("wrapText — follows CSS pre-wrap + break-words", () => {
  const W = (chars: number, size = 10) => chars * size * 0.6;

  it("one line when it fits", () => {
    expect(wrapText("Auth Service", W(20), 10)).toEqual(["Auth Service"]);
  });

  it("breaks lines at spaces", () => {
    expect(wrapText("Auth Service Gateway", W(12), 10)).toEqual(["Auth Service", "Gateway"]);
  });

  it("breaks by character when one word is wider than the width", () => {
    expect(wrapText("Supercalifragilistic", W(8), 10)).toEqual(["Supercal", "ifragili", "stic"]);
  });

  it("a newline character becomes a line break", () => {
    expect(wrapText("a\nb", W(20), 10)).toEqual(["a", "b"]);
  });

  it("Hangul can break between syllables — as in the browser", () => {
    // 4 syllables = 4 × 0.865 × 10 = 34.6, 3 syllables = 25.95
    expect(wrapText("결제서비", 30, 10)).toEqual(["결제서", "비"]);
  });

  it("an empty string has no lines, not one empty line", () => {
    expect(wrapText("", W(10), 10)).toEqual([]);
  });
});

describe("ellipsize — for single-line truncation such as icon labels", () => {
  it("leaves it alone when it fits", () => {
    expect(ellipsize("API", 100, 10)).toBe("API");
  });

  it("when it overflows, fits within the width including the ellipsis", () => {
    const out = ellipsize("Payment Gateway", 10 * 0.6 * 8, 10);
    expect(out.endsWith("…")).toBe(true);
    expect(textWidth(out, 10)).toBeLessThanOrEqual(10 * 0.6 * 8);
  });
});

describe("wrapRuns — styled lines broken like wrapText, each letter at its own size (#282)", () => {
  const plain = (text: string, w: number, px = 12) =>
    wrapRuns(textRuns(text, undefined, px), w).map((l) => l.runs.map((r) => r.text).join(""));

  it("an unstyled text breaks exactly as wrapText", () => {
    for (const [text, w] of [
      ["Payment gateway service", 80],
      ["Supercalifragilistic", 50],
      ["one\ntwo three", 40],
      ["결제 서비스 게이트웨이", 60],
      ["fits", 200],
    ] as const) {
      expect(plain(text, w)).toEqual(wrapText(text, w, 12));
    }
    expect(plain("", 100)).toEqual([]);
  });

  it("a bigger word takes more room and makes its line taller", () => {
    // "Charges " at 11px is 52.8 wide; "cards" at 22px is 66 — together 112.8
    const style = { spans: [{ from: 8, to: 13, size: "XL" as const }] };
    const wide = wrapRuns(textRuns("Charges cards", style, 11), 120);
    expect(wide).toHaveLength(1);
    expect(wide[0]?.px).toBe(22);
    const narrow = wrapRuns(textRuns("Charges cards", style, 11), 100);
    expect(narrow.map((l) => [l.runs.map((r) => r.text).join(""), l.px])).toEqual([
      ["Charges", 11],
      ["cards", 22],
    ]);
  });

  it("keeps each run's marks across a break", () => {
    const style = { bold: true, spans: [{ from: 0, to: 3, italic: true }] };
    const lines = wrapRuns(textRuns("abc def", style, 12), 30);
    expect(lines.map((l) => l.runs.map((r) => [r.text, r.bold, r.italic]))).toEqual([
      [["abc", true, true]],
      [["def", true, false]],
    ]);
  });
});

describe("styled runs — the helpers every drawing of a styled text shares (#282)", () => {
  const run = (
    text: string,
    px = 12,
    marks: Partial<Record<"bold" | "italic" | "strike", boolean>> = {},
  ) => ({
    text,
    px,
    bold: false,
    italic: false,
    strike: false,
    ...marks,
  });

  it("runsWidth measures each run at its own size", () => {
    expect(runsWidth([run("ab", 10), run("cd", 20)])).toBeCloseTo(
      textWidth("ab", 10) + textWidth("cd", 20),
    );
    expect(runsWidth([])).toBe(0);
  });

  it("runsText is the runs' words", () => {
    expect(runsText([run("Charges "), run("cards", 22)])).toBe("Charges cards");
  });

  it("sliceRuns cuts runs by offsets in their words, keeping each run's marks", () => {
    const runs = [run("ab"), run("cde", 20, { bold: true }), run("f")];
    expect(sliceRuns(runs, 1, 4)).toEqual([run("b"), run("cd", 20, { bold: true })]);
    expect(sliceRuns(runs, 0, 6)).toEqual(runs);
    expect(sliceRuns(runs, 3, 3)).toEqual([]);
  });

  it("joinLines runs a text's lines together, a break drawn as a space at the whole size", () => {
    const line = joinLines(textRuns("ab\ncd", { spans: [{ from: 3, to: 5, size: "XL" }] }, 11), 11);
    expect(line.runs.map((r) => [r.text, r.px])).toEqual([
      ["ab ", 11],
      ["cd", 22],
    ]);
    expect(line.px).toBe(22);
    expect(joinLines(textRuns("", undefined, 11), 13)).toEqual({ runs: [], px: 13 });
  });

  it("plainAt: every letter unmarked at that size — a style that only sizes the whole text", () => {
    expect(plainAt(textRuns("a b\nc", { size: "L" }, 12), 16)).toBe(true);
    expect(plainAt(textRuns("a b", { size: "L" }, 12), 12)).toBe(false);
    expect(plainAt(textRuns("a b", { bold: true }, 12), 12)).toBe(false);
    expect(plainAt(textRuns("a b", { spans: [{ from: 0, to: 1, size: "S" }] }, 12), 12)).toBe(
      false,
    );
  });

  it("ellipsizeRuns cuts one styled line with an ellipsis at the whole size, as ellipsize does", () => {
    const plain = textRuns("Payments Gateway", undefined, 12)[0]!.runs;
    expect(runsText(ellipsizeRuns(plain, 88, 12))).toBe(ellipsize("Payments Gateway", 88, 12));
    expect(ellipsizeRuns(plain, 500, 12)).toBe(plain);
    const big = textRuns("ab cdef", { spans: [{ from: 3, to: 7, size: "XL" }] }, 12)[0]!.runs;
    const cut = ellipsizeRuns(big, 60, 12);
    expect(runsWidth(cut)).toBeLessThanOrEqual(60);
    expect(cut[cut.length - 1]).toMatchObject({ text: "…", px: 12 });
    expect(runsText(cut)).toBe("ab cd…");
  });
});
