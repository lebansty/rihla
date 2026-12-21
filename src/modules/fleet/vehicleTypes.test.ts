import { readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { capacityFor, normalizeVehicleNumber, VEHICLE_NUMBER_RE, VEHICLE_TYPES, VEHICLE_TYPE_VALUES, vehicleLabel } from "./vehicleTypes";

describe("vehicle catalogue", () => {
  it("has the 37 vehicle types, each value unique", () => {
    expect(VEHICLE_TYPES).toHaveLength(37);
    expect(new Set(VEHICLE_TYPE_VALUES).size).toBe(37);
  });

  it("matches the Prisma VehicleType enum exactly", () => {
    const schema = readFileSync(path.resolve(__dirname, "../../../prisma/schema.prisma"), "utf8");
    const block = schema.match(/enum VehicleType \{([\s\S]*?)\}/)![1];
    const prismaValues = block.split("\n").map((l) => l.replace(/\/\/.*/, "").trim()).filter(Boolean);
    expect([...prismaValues].sort()).toEqual([...VEHICLE_TYPE_VALUES].sort());
  });

  it("gives every type a label and a positive capacity", () => {
    for (const t of VEHICLE_TYPES) {
      expect(vehicleLabel(t.value)).toBe(t.label);
      expect(capacityFor(t.value)).toBeGreaterThan(0);
    }
    expect(vehicleLabel("T3_REEFER")).toMatch(/Reefer/);
  });

  it("normalises and validates vehicle numbers (India and UAE formats)", () => {
    expect(normalizeVehicleNumber(" mh 12-ab 1234 ")).toBe("MH12AB1234");
    expect(VEHICLE_NUMBER_RE.test("MH12AB1234")).toBe(true);
    expect(VEHICLE_NUMBER_RE.test(normalizeVehicleNumber("DXB 12345"))).toBe(true);
    expect(VEHICLE_NUMBER_RE.test("AB1")).toBe(false);
    expect(VEHICLE_NUMBER_RE.test("MH12AB1234MH12AB")).toBe(false);
  });
});
