import { describe, expect, it } from "vitest";

import { advance, ellipsize, textWidth, wrapRuns, wrapText } from "../textLayout";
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
