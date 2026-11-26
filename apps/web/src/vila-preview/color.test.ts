import { it, expect } from "vitest";
import { hsvHex, hexHsv } from "./color";
it("maps visual hue/saturation/value accurately and roundtrips selected colors", () => {
  expect(hsvHex(0, 1, 1)).toBe("#FF0000");
  expect(hsvHex(120, 1, 1)).toBe("#00FF00");
  for (const hex of ["#F0525A", "#000000", "#FFFFFF", "#5895F8"]) {
    const p = hexHsv(hex);
    expect(hsvHex(p.h, p.s, p.v)).toBe(hex);
  }
});
