import { describe, expect, it } from "vitest";
import { formatCargo } from "./format";

describe("formatCargo", () => {
  it("is null when nothing was given", () => {
    expect(formatCargo({})).toBeNull();
    expect(formatCargo({ lengthM: null, widthM: null, heightM: null, pieces: null })).toBeNull();
  });
  it("shows the size and the pieces", () => {
    expect(formatCargo({ lengthM: 4, widthM: 2.25, heightM: 1.8, pieces: 24 })).toBe("4 × 2.25 × 1.8 m (L × W × H) · 24 pieces");
    expect(formatCargo({ lengthM: 6 })).toBe("6 × ? × ? m (L × W × H)");
    expect(formatCargo({ pieces: 1 })).toBe("1 piece");
  });
});
