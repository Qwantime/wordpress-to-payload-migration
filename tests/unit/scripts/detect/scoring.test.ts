import { CONFIDENCE_THRESHOLD, decideVerdict, type PlatformScore } from "#detect/scoring.ts";

function score(value: number, hasTier1Strong: boolean): PlatformScore {
  return { score: value, hasTier1Strong, signals: [] };
}

describe("decideVerdict", () => {
  it("returns wordpress when the score clears the threshold on a tier-1 strong signal", () => {
    expect(decideVerdict({ wordpress: score(CONFIDENCE_THRESHOLD, true) })).toBe("wordpress");
  });

  it("returns unknown below the threshold", () => {
    expect(decideVerdict({ wordpress: score(CONFIDENCE_THRESHOLD - 1, true) })).toBe("unknown");
  });

  it("returns unknown without a tier-1 strong signal, however high the score", () => {
    expect(decideVerdict({ wordpress: score(CONFIDENCE_THRESHOLD * 3, false) })).toBe("unknown");
  });
});
