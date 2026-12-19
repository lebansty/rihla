import { describe, expect, it } from "vitest";
import { haversine, pathLength, remainingAlongRoute, resample, type LatLng } from "./geo";

const mumbai: LatLng = [19.076, 72.8777];
const pune: LatLng = [18.5204, 73.8567];

describe("geo", () => {
  it("measures great-circle distance", () => {
    const d = haversine(mumbai, pune);
    expect(d).toBeGreaterThan(115_000);
    expect(d).toBeLessThan(125_000);
  });
  it("resamples a path into evenly spaced points with fixed ends", () => {
    const pts = resample([mumbai, pune], 11);
    expect(pts).toHaveLength(11);
    expect(pts[0]).toEqual(mumbai);
    expect(pts[10]).toEqual(pune);
    expect(Math.abs(pathLength(pts) - haversine(mumbai, pune))).toBeLessThan(10);
  });
  it("computes remaining distance along the route", () => {
    const route = resample([mumbai, pune], 21);
    expect(remainingAlongRoute(route, route[10])).toBeCloseTo(pathLength(route) / 2, -2);
    expect(remainingAlongRoute(route, pune)).toBeLessThan(1);
  });
});
