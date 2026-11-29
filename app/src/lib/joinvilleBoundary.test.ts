import { describe, expect, it } from "vitest";
import { isInsideJoinville } from "@/lib/joinvilleBoundary";

describe("isInsideJoinville", () => {
  it("accepts downtown Joinville", () => {
    expect(isInsideJoinville({ lat: -26.3044, lng: -48.8456 })).toBe(true);
  });

  it("accepts the western rural area of the municipality", () => {
    expect(isInsideJoinville({ lat: -26.17, lng: -49.1 })).toBe(true);
  });

  it("rejects neighbouring cities", () => {
    expect(isInsideJoinville({ lat: -26.4847, lng: -49.0663 })).toBe(false);
    expect(isInsideJoinville({ lat: -26.2439, lng: -48.6386 })).toBe(false);
  });
});
