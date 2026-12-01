import { describe, expect, it } from "vitest";

import {
  applyMarks,
  defaultTextPx,
  marksState,
  normalizeTextSize,
  normalizeTextStyle,
  parsePx,
  setWholeMarks,
  sizePx,
  styleOfLetters,
  stepDown,
  stepOf,
  remapTextStyle,
  removeTextRange,
  sameTextStyle,
  stepUp,
  textKind,
  textLetters,
  textRuns,
  textStyleErrors,
} from "../textStyle";

describe("sizes — S · M · L · XL from the text's own default, px otherwise", () => {
  it("steps from M: S = M−2, L = M×4/3 rounded, XL = M×2", () => {
    expect([sizePx("S", 12), sizePx("M", 12), sizePx("L", 12), sizePx("XL", 12)]).toEqual([
      10, 12, 16, 24,
    ]);
    expect([sizePx("S", 11), sizePx("M", 11), sizePx("L", 11), sizePx("XL", 11)]).toEqual([
      9, 11, 15, 22,
    ]);
  });

  it("no size is M; a px is kept within 8–96, whole", () => {
    expect(sizePx(undefined, 13)).toBe(13);
    expect(sizePx(20, 12)).toBe(20);
    expect(normalizeTextSize(3)).toBe(8);
    expect(normalizeTextSize(200)).toBe(96);
    expect(normalizeTextSize(14.6)).toBe(15);
    expect(normalizeTextSize("L")).toBe("L");
    expect(normalizeTextSize("huge")).toBeUndefined();
    expect(normalizeTextSize(Number.NaN)).toBeUndefined();
  });

  it("a px on a step shows that step; between steps none", () => {
    expect(stepOf(16, 12)).toBe("L");
    expect(stepOf("XL", 12)).toBe("XL");
    expect(stepOf(undefined, 12)).toBe("M");
    expect(stepOf(14, 12)).toBeUndefined();
  });

  it("A+ / A− move a step from where the text is, stopping at XL and S", () => {
    expect(stepUp(undefined, 12)).toBe("L");
    expect(stepUp("L", 12)).toBe("XL");
    expect(stepUp("XL", 12)).toBe("XL");
    expect(stepDown("M", 12)).toBe("S");
    expect(stepDown("S", 12)).toBe("S");
    // a px off the steps goes to the nearest step above or below
    expect(stepUp(14, 12)).toBe("L");
    expect(stepDown(14, 12)).toBe("M");
    expect(stepUp(40, 12)).toBe(40);
    expect(stepDown(8, 12)).toBe(8);
  });

  it("each text has its own M", () => {
    expect(defaultTextPx("rect", "label")).toBe(12);
    expect(defaultTextPx("text", "label")).toBe(13);
    expect(defaultTextPx("fragment", "label")).toBe(11);
    expect(defaultTextPx("rect", "description")).toBe(11);
    expect(defaultTextPx("class", "attributes")).toBe(11.5);
    expect(defaultTextPx("entity", "columns")).toBe(11.5);
    expect(defaultTextPx("edge", "labelStart")).toBe(11);
  });

  it("kinds for the remembered size: name, description, row, line label", () => {
    expect(textKind("node", "label")).toBe("name");
    expect(textKind("node", "description")).toBe("description");
    expect(textKind("node", "methods")).toBe("row");
    expect(textKind("edge", "label")).toBe("lineLabel");
  });
});

describe("normalizeTextStyle — what a file or an agent hands in, made sound", () => {
  it("nothing left is no style", () => {
    expect(normalizeTextStyle("Payments", undefined)).toBeUndefined();
    expect(normalizeTextStyle("Payments", {})).toBeUndefined();
    expect(normalizeTextStyle("Payments", { size: "M", bold: false })).toBeUndefined();
  });

  it("keeps the whole text's marks", () => {
    expect(normalizeTextStyle("Payments", { bold: true, size: "L" })).toEqual({
      bold: true,
      size: "L",
    });
  });

  it("cuts spans to the text, drops empty and unknown ones, sorts them", () => {
    expect(
      normalizeTextStyle("Charges cards", {
        spans: [
          { from: 8, to: 99, italic: true },
          { from: 0, to: 0, bold: true },
          { from: 2, to: 1, bold: true },
          { from: 0, to: 7, bold: true, colour: "red" } as never,
          { from: 3, to: 5 },
        ],
      }),
    ).toEqual({
      spans: [
        { from: 0, to: 7, bold: true },
        { from: 8, to: 13, italic: true },
      ],
    });
  });

  it("joins touching spans that are the same, lays overlapping ones flat", () => {
    expect(
      normalizeTextStyle("abcdefgh", {
        spans: [
          { from: 0, to: 2, bold: true },
          { from: 2, to: 4, bold: true },
          { from: 3, to: 6, italic: true },
        ],
      }),
    ).toEqual({
      spans: [
        { from: 0, to: 3, bold: true },
        { from: 3, to: 4, bold: true, italic: true },
        { from: 4, to: 6, italic: true },
      ],
    });
  });

  it("a span saying what the whole says is dropped; one undoing it stays", () => {
    expect(
      normalizeTextStyle("abcdef", {
        bold: true,
        spans: [
          { from: 0, to: 2, bold: true },
          { from: 2, to: 4, bold: false },
        ],
      }),
    ).toEqual({ bold: true, spans: [{ from: 2, to: 4, bold: false }] });
  });

  it("a span's M means the text's own size, under a bigger whole", () => {
    expect(
      normalizeTextStyle("abcdef", { size: "L", spans: [{ from: 0, to: 2, size: "M" }] }),
    ).toEqual({ size: "L", spans: [{ from: 0, to: 2, size: "M" }] });
  });

  it("an empty text keeps only the whole marks", () => {
    expect(
      normalizeTextStyle("", { bold: true, spans: [{ from: 0, to: 2, italic: true }] }),
    ).toEqual({ bold: true });
  });
});

describe("textRuns — what to draw, line by line", () => {
  it("a plain text is one run per line at M", () => {
    expect(textRuns("Order\nservice", undefined, 12)).toEqual([
      { px: 12, runs: [{ text: "Order", px: 12, bold: false, italic: false, strike: false }] },
      { px: 12, runs: [{ text: "service", px: 12, bold: false, italic: false, strike: false }] },
    ]);
  });

  it("spans cut runs; a line is as tall as its biggest letter", () => {
    const lines = textRuns(
      "Charges cards",
      { spans: [{ from: 8, to: 13, size: "XL", bold: true }] },
      11,
    );
    expect(lines).toEqual([
      {
        px: 22,
        runs: [
          { text: "Charges ", px: 11, bold: false, italic: false, strike: false },
          { text: "cards", px: 22, bold: true, italic: false, strike: false },
        ],
      },
    ]);
  });

  it("a span across a line break styles both sides; an empty line keeps the whole size", () => {
    const lines = textRuns(
      "ab\n\ncd",
      { size: "L", spans: [{ from: 1, to: 6, italic: true }] },
      12,
    );
    expect(lines.map((l) => l.px)).toEqual([16, 16, 16]);
    expect(lines[0]?.runs.map((r) => [r.text, r.italic])).toEqual([
      ["a", false],
      ["b", true],
    ]);
    expect(lines[1]?.runs).toEqual([]);
    expect(lines[2]?.runs.map((r) => [r.text, r.italic])).toEqual([["cd", true]]);
  });
});

describe("applying marks", () => {
  it("to some words — a span", () => {
    expect(applyMarks("Charges cards", undefined, 8, 13, { bold: true })).toEqual({
      spans: [{ from: 8, to: 13, bold: true }],
    });
  });

  it("to every letter — the whole text's mark", () => {
    expect(
      applyMarks("Charges", { spans: [{ from: 0, to: 3, bold: true }] }, 0, 7, { bold: true }),
    ).toEqual({
      bold: true,
    });
  });

  it("taking a mark off part of a whole-bold text", () => {
    expect(applyMarks("abcdef", { bold: true }, 0, 2, { bold: false })).toEqual({
      bold: true,
      spans: [{ from: 0, to: 2, bold: false }],
    });
  });

  it("a size to a range; the whole size untouched elsewhere", () => {
    expect(applyMarks("abcdef", { size: "L" }, 2, 4, { size: 30 })).toEqual({
      size: "L",
      spans: [{ from: 2, to: 4, size: 30 }],
    });
  });

  it("setWholeMarks sets the whole text and clears the same mark from its spans", () => {
    expect(
      setWholeMarks(
        "abcdef",
        { spans: [{ from: 0, to: 2, bold: true, size: "XL" }] },
        { size: "S" },
      ),
    ).toEqual({ size: "S", spans: [{ from: 0, to: 2, bold: true }] });
    expect(setWholeMarks("abcdef", { bold: true }, { bold: false })).toBeUndefined();
  });
});

describe("marksState — what the bar shows for a range", () => {
  it("on when every letter has it, mixed sizes say so", () => {
    const style = { spans: [{ from: 0, to: 3, bold: true as const, size: "L" as const }] };
    expect(marksState("abcdef", style, 0, 3, 12)).toEqual({
      bold: true,
      italic: false,
      strike: false,
      size: "L",
    });
    expect(marksState("abcdef", style, 0, 6, 12)).toEqual({
      bold: false,
      italic: false,
      strike: false,
      size: "mixed",
    });
  });

  it("a caret reads the letter before it (the first letter at the start)", () => {
    const style = { spans: [{ from: 0, to: 3, italic: true as const }] };
    expect(marksState("abcdef", style, 3, 3, 12).italic).toBe(true);
    expect(marksState("abcdef", style, 0, 0, 12).italic).toBe(true);
    expect(marksState("abcdef", style, 4, 4, 12).italic).toBe(false);
  });
});

describe("textStyleErrors — what the bridge refuses", () => {
  it("accepts a sound style", () => {
    expect(
      textStyleErrors(
        { bold: true, size: "L", spans: [{ from: 0, to: 3, size: 20 }] },
        "textStyles.label",
      ),
    ).toEqual([]);
  });

  it("names each problem with its path", () => {
    expect(
      textStyleErrors(
        { bold: "yes", size: "huge", spans: [{ from: -1, to: 2.5 }, "x"], colour: 1 },
        "t",
      ),
    ).toEqual([
      "t.bold must be a boolean",
      "t.size must be S, M, L, XL or a whole number 8–96",
      "t.spans[0].from must be a whole number ≥ 0",
      "t.spans[0].to must be a whole number ≥ 0",
      "t.spans[1] must be an object",
      "t.colour is not a text style field (bold, italic, strike, size, spans)",
    ]);
    expect(textStyleErrors(4, "t")).toEqual(["t must be an object"]);
    expect(textStyleErrors({ size: 200 }, "t")).toEqual([
      "t.size must be S, M, L, XL or a whole number 8–96",
    ]);
  });
});

describe("letters — the editor's view of a style", () => {
  it("round-trips through letters", () => {
    const style = { size: "L" as const, spans: [{ from: 2, to: 4, bold: true }] };
    const letters = textLetters("abcdef", style);
    expect(letters[2]).toEqual({ bold: true, italic: false, strike: false, size: "L" });
    expect(styleOfLetters("abcdef", letters, style)).toEqual(style);
  });

  it("an emptied text keeps the whole marks it had", () => {
    expect(styleOfLetters("", [], { size: "XL", spans: [{ from: 0, to: 1, bold: true }] })).toEqual(
      {
        size: "XL",
      },
    );
  });
});

describe("remapTextStyle — a style kept through the store's cleaning", () => {
  it("a blank row dropped: the words after it keep their marks", () => {
    const style = { spans: [{ from: 7, to: 12, bold: true }] };
    // "+ id\n\n+ total" → "+ id\n+ total": "total" moves one letter left
    expect(
      remapTextStyle("+ id\n\n+ total", "+ id\n+ total", {
        spans: [{ from: 8, to: 13, bold: true }],
      }),
    ).toEqual(style);
  });

  it("trimmed ends", () => {
    expect(
      remapTextStyle("  Pay now ", "Pay now", { spans: [{ from: 6, to: 9, italic: true }] }),
    ).toEqual({
      spans: [{ from: 4, to: 7, italic: true }],
    });
  });

  it("sameTextStyle compares what is drawn", () => {
    expect(sameTextStyle("abc", { size: "M" }, undefined)).toBe(true);
    expect(sameTextStyle("abc", { bold: true }, { spans: [{ from: 0, to: 3, bold: true }] })).toBe(
      true,
    );
    expect(sameTextStyle("abc", { bold: true }, undefined)).toBe(false);
  });
});

describe("review fixes (#282)", () => {
  it("marksState: a line break counts for no mark — two bold lines read bold, one size reads it", () => {
    const style = {
      spans: [
        { from: 0, to: 2, bold: true, size: "L" as const },
        { from: 3, to: 5, bold: true, size: "L" as const },
      ],
    };
    expect(marksState("ab\ncd\nef", style, 0, 5, 12)).toEqual({
      bold: true,
      italic: false,
      strike: false,
      size: "L",
    });
  });

  it("remapTextStyle: a tab or a no-break space cleaned to a space keeps the marks on their word", () => {
    expect(
      remapTextStyle("a\tb bold", "a b bold", { spans: [{ from: 4, to: 8, bold: true }] }),
    ).toEqual({
      spans: [{ from: 4, to: 8, bold: true }],
    });
    expect(
      remapTextStyle("a\u00a0b bold", "a b bold", { spans: [{ from: 4, to: 8, bold: true }] }),
    ).toEqual({
      spans: [{ from: 4, to: 8, bold: true }],
    });
  });

  it("the bridge refuses a px that is not whole, and too many spans", () => {
    expect(textStyleErrors({ size: 12.5 }, "t")).toEqual([
      "t.size must be S, M, L, XL or a whole number 8–96",
    ]);
    const spans = Array.from({ length: 501 }, (_, i) => ({ from: i, to: i + 1, bold: true }));
    expect(textStyleErrors({ spans }, "t")).toEqual(["t.spans has more than 500 spans"]);
  });

  it("parsePx: a typed size made whole and kept within 8–96", () => {
    expect([parsePx("14"), parsePx(" 200 "), parsePx("11.5"), parsePx(""), parsePx("x")]).toEqual([
      14,
      96,
      12,
      undefined,
      undefined,
    ]);
  });
});

describe("removeTextRange — a row taken out, the others keep their styles", () => {
  it("the bold word after the removed row stays on its word; the whole size stays", () => {
    // rows "+ id" / "+ x" / "+ total", total bold, the field L: the middle row goes
    const out = removeTextRange(
      "+ id\n+ x\n+ total",
      { size: "L", spans: [{ from: 11, to: 16, bold: true }] },
      5,
      9,
    );
    expect(out).toEqual({
      text: "+ id\n+ total",
      style: { size: "L", spans: [{ from: 7, to: 12, bold: true }] },
    });
  });
});
