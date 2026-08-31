import { SafetyRulesRouter } from "@yangwa/safety-rules-poc";
import { describe, expect, it } from "vitest";

describe("deterministic synthetic safety rules", () => {
  it("returns only versioned locked references for known synthetic enums", () => {
    const result = new SafetyRulesRouter().route("SYNTHETIC_CRITICAL");
    expect(result).toEqual({
      decision: "LOCKED_ESCALATION",
      ruleVersion: "safety-rules-synthetic-v1",
      lockedResponseRef: "LOCKED_SYNTHETIC_URGENT_REF",
      marker: "SYNTHETIC_ONLY / NOT_FOR_CLINICAL_USE",
    });
    expect(Object.keys(result).sort()).toEqual(
      ["decision", "lockedResponseRef", "marker", "ruleVersion"].sort(),
    );
  });

  it("fails closed for unknown or non-synthetic input", () => {
    const router = new SafetyRulesRouter();
    expect(router.route("SYNTHETIC_UNKNOWN").decision).toBe("FAIL_CLOSED");
    expect(router.route("untrusted-free-form-input").decision).toBe("FAIL_CLOSED");
  });
});
