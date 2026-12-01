import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { RichText } from "../RichText";

const shown = (ui: React.ReactElement) =>
  render(<div data-testid="box">{ui}</div>).getByTestId("box");

describe("RichText — a styled text on the canvas (#282)", () => {
  it("an unstyled text is the bare string, as before", () => {
    const box = shown(<RichText text={"Order\nservice"} m={12} />);
    expect(box.innerHTML).toBe("Order\nservice");
  });

  it("runs become spans carrying only what differs from the text's own size", () => {
    const box = shown(
      <RichText
        text="Charges cards now"
        style={{
          spans: [
            { from: 8, to: 13, bold: true, size: "XL" },
            { from: 14, to: 17, italic: true, strike: true },
          ],
        }}
        m={11}
      />,
    );
    const spans = [...box.querySelectorAll("span")];
    expect(spans.map((s) => s.textContent)).toEqual(["Charges ", "cards", " ", "now"]);
    expect(spans[0]?.getAttribute("style")).toBeNull();
    expect(spans[1]).toHaveStyle({ fontSize: "22px", fontWeight: "700" });
    expect(spans[3]).toHaveStyle({ fontStyle: "italic", textDecoration: "line-through" });
  });

  it("keeps line breaks between the lines", () => {
    const box = shown(<RichText text={"ab\ncd"} style={{ bold: true }} m={12} />);
    expect(box.textContent).toBe("ab\ncd");
    expect(box.querySelectorAll("span")).toHaveLength(2);
  });
});
