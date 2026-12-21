import { readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { capacityFor, loadTypesFor, normalizeVehicleNumber, VEHICLE_NUMBER_RE, VEHICLE_TYPES, VEHICLE_TYPE_VALUES, vehicleFit, vehicleLabel } from "./vehicleTypes";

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

describe("which loads a driver's vehicle can carry", () => {
  const load = (vehicleType: string, weightTonnes: number) => ({ vehicleType, weightTonnes });

  it("a bigger vehicle of the same kind can take smaller loads, never bigger ones", () => {
    expect(loadTypesFor("T5_OPEN")).toEqual(["T1_OPEN", "T3_OPEN", "T5_OPEN"]);
    expect(vehicleFit("T5_OPEN", load("T3_OPEN", 3)).ok).toBe(true);
    expect(vehicleFit("T5_OPEN", load("T7_OPEN", 5)).ok).toBe(false);
  });

  it("body kinds never mix", () => {
    expect(vehicleFit("T10_OPEN", load("T3_REEFER", 2)).ok).toBe(false);
    expect(vehicleFit("FT20_REEFER", load("T10_REEFER", 8)).ok).toBe(true);
    expect(vehicleFit("FT40_FLATBED", load("FT40_SIDE_CURTAIN", 10)).ok).toBe(false);
  });

  it("the load's weight must be within the vehicle's capacity", () => {
    const fit = vehicleFit("T5_OPEN", load("T3_OPEN", 5.5));
    expect(fit.ok).toBe(false);
    if (!fit.ok) expect(fit.reason).toMatch(/up to 5 t/);
    expect(vehicleFit("T5_OPEN", load("T5_OPEN", 5)).ok).toBe(true);
  });

  it("containers: a 40 ft trailer takes 20 ft containers; crane jobs need the crane trailer", () => {
    expect(vehicleFit("FT40_CONTAINER_TRAILER", load("FT20_CONTAINER", 18)).ok).toBe(true);
    expect(vehicleFit("FT20_CONTAINER", load("FT40_CONTAINER_TRAILER", 18)).ok).toBe(false);
    expect(vehicleFit("FT40_CONTAINER_TRAILER", load("FT40_TRAILER_CRANE", 10)).ok).toBe(false);
    expect(vehicleFit("FT40_TRAILER_CRANE", load("FT40_CONTAINER_TRAILER", 10)).ok).toBe(true);
  });

  it("forklifts and cranes: bigger lifts smaller", () => {
    expect(vehicleFit("FORKLIFT_7T", load("FORKLIFT_3T", 3)).ok).toBe(true);
    expect(vehicleFit("CRANE_100T", load("CRANE_200T", 50)).ok).toBe(false);
  });

  it("no vehicle set → nothing fits; every vehicle fits its own type", () => {
    expect(vehicleFit(null, load("T1_OPEN", 1)).ok).toBe(false);
    for (const t of VEHICLE_TYPES) expect(vehicleFit(t.value, load(t.value, t.capacityTonnes)).ok).toBe(true);
  });
});
