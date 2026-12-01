import { describe, expect, it } from "vitest";

import { ICON_IDS, ICON_LABELS, matchIcons } from "../iconIds";

describe("matchIcons — the icon picker's search", () => {
  it("an empty or blank query keeps every icon, in order", () => {
    expect(matchIcons("")).toEqual([...ICON_IDS]);
    expect(matchIcons("   ")).toEqual([...ICON_IDS]);
  });

  it("keeps the icons whose name holds the words, ignoring case", () => {
    const found = matchIcons("SER");
    expect(found.length).toBeGreaterThan(0);
    for (const id of found) expect(ICON_LABELS[id].toLowerCase()).toContain("ser");
    expect(found).toContain("server");
    expect(found).toContain("user");
  });

  it("keeps the set's order", () => {
    const found = matchIcons("ser");
    const order = found.map((id) => ICON_IDS.indexOf(id));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("finds nothing for a word no icon holds", () => {
    expect(matchIcons("zebra")).toEqual([]);
  });
});
