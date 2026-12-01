import { describe, expect, it } from "vitest";

import { decodeMarkdownLabel } from "../markdownLabel";

/** text as Mermaid's flowchart db hands a Markdown string back (backticks gone, entities as sentinels) */
describe("decodeMarkdownLabel — a Markdown string's text and its bold and italic (#282)", () => {
  it("A bold word is a span; the markers go", () => {
    expect(decodeMarkdownLabel("**Payments** service")).toEqual({
      text: "Payments service",
      style: { spans: [{ from: 0, to: 8, bold: true }] },
    });
  });

  it("A name marked as a whole is the whole text's mark", () => {
    expect(decodeMarkdownLabel("*All italic*")).toEqual({
      text: "All italic",
      style: { italic: true },
    });
    expect(decodeMarkdownLabel("__Bold__")).toEqual({ text: "Bold", style: { bold: true } });
    expect(decodeMarkdownLabel("_it_")).toEqual({ text: "it", style: { italic: true } });
    expect(decodeMarkdownLabel("***Both***")).toEqual({
      text: "Both",
      style: { bold: true, italic: true },
    });
  });

  it("Nested marks, and marks that meet inside a word", () => {
    expect(decodeMarkdownLabel("*Pay **now***")).toEqual({
      text: "Pay now",
      style: { italic: true, spans: [{ from: 4, to: 7, bold: true }] },
    });
    expect(decodeMarkdownLabel("**Pay***ments*")).toEqual({
      text: "Payments",
      style: {
        spans: [
          { from: 0, to: 3, bold: true },
          { from: 3, to: 8, italic: true },
        ],
      },
    });
  });

  it("A mark written with _ holds one written with *, as the export writes them", () => {
    expect(decodeMarkdownLabel("_결제 **서비스**는_")).toEqual({
      text: "결제 서비스는",
      style: { italic: true, spans: [{ from: 3, to: 6, bold: true }] },
    });
  });

  it("Plain text with no marks has no style", () => {
    expect(decodeMarkdownLabel("Just words")).toEqual({ text: "Just words" });
  });

  it("A _ inside a word, a lone *, a mark that never closes and a backslash escape are text", () => {
    expect(decodeMarkdownLabel("snake_case_name")).toEqual({ text: "snake_case_name" });
    expect(decodeMarkdownLabel("a * b")).toEqual({ text: "a * b" });
    expect(decodeMarkdownLabel("**open")).toEqual({ text: "**open" });
    expect(decodeMarkdownLabel("\\*not\\* bold")).toEqual({ text: "*not* bold" });
  });

  it("Entities decode after the marks are read, offsets counted in the decoded text", () => {
    expect(decodeMarkdownLabel("ﬂ°quot¶ßQﬂ°quot¶ß **ﬂ°°60¶ßTﬂ°°62¶ß** C#35;")).toEqual({
      text: '"Q" <T> C#',
      style: { spans: [{ from: 4, to: 7, bold: true }] },
    });
    // entities the export writes for Markdown's own characters are letters again
    expect(decodeMarkdownLabel("**aﬂ°°95¶ßb** ﬂ°°42¶ßcﬂ°°42¶ß")).toEqual({
      text: "a_b *c*",
      style: { spans: [{ from: 0, to: 3, bold: true }] },
    });
  });

  it("Line breaks are lines, and a mark on each line is that line's", () => {
    expect(decodeMarkdownLabel("**One**<br>Two")).toEqual({
      text: "One\nTwo",
      style: { spans: [{ from: 0, to: 3, bold: true }] },
    });
    expect(decodeMarkdownLabel("one\n*two*")).toEqual({
      text: "one\ntwo",
      style: { spans: [{ from: 4, to: 7, italic: true }] },
    });
  });

  it("Spaces around the text are trimmed and the spans move with it", () => {
    expect(decodeMarkdownLabel("  **A** b  ")).toEqual({
      text: "A b",
      style: { spans: [{ from: 0, to: 1, bold: true }] },
    });
  });

  it("A tag's attributes are not read as marks", () => {
    expect(decodeMarkdownLabel('<span class="a_b">x_y</span> **z**')).toEqual({
      text: "x_y z",
      style: { spans: [{ from: 4, to: 5, bold: true }] },
    });
  });
});
