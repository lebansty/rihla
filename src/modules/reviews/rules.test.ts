import { describe, expect, it } from "vitest";
import { canReviewTrip, fromAggregate, reviewSchema, summarize } from "./rules";

describe("reviews rules", () => {
  it("allows reviews only after delivery and only with a driver", () => {
    expect(canReviewTrip("DELIVERED", true)).toBe(true);
    expect(canReviewTrip("CLOSED", true)).toBe(true);
    expect(canReviewTrip("DISPUTED", true)).toBe(true);
    expect(canReviewTrip("IN_TRANSIT", true)).toBe(false);
    expect(canReviewTrip("POSTED", false)).toBe(false);
    expect(canReviewTrip("CANCELLED", true)).toBe(false);
    expect(canReviewTrip("CLOSED", false)).toBe(false);
  });

  it("summarizes ratings to one decimal", () => {
    expect(summarize([])).toEqual({ average: null, count: 0 });
    expect(summarize([5, 4, 4])).toEqual({ average: 4.3, count: 3 });
    expect(fromAggregate(4.666, 3)).toEqual({ average: 4.7, count: 3 });
    expect(fromAggregate(null, 0)).toEqual({ average: null, count: 0 });
  });

  it("validates stars and trims comments", () => {
    expect(reviewSchema.safeParse({ rating: 0 }).success).toBe(false);
    expect(reviewSchema.safeParse({ rating: 6 }).success).toBe(false);
    expect(reviewSchema.safeParse({ rating: 3.5 }).success).toBe(false);
    expect(reviewSchema.parse({ rating: 5, comment: "  great  " })).toEqual({ rating: 5, comment: "great" });
    expect(reviewSchema.parse({ rating: 4, comment: "   " })).toEqual({ rating: 4, comment: undefined });
  });
});
