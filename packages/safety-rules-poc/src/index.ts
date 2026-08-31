export type SyntheticSafetySignal = "SYNTHETIC_CRITICAL" | "SYNTHETIC_ESCALATE" | "SYNTHETIC_CLEAR";

export interface SafetyRouteResult {
  readonly decision: "LOCKED_ESCALATION" | "LOCKED_CONTACT" | "NO_RULE_MATCH" | "FAIL_CLOSED";
  readonly ruleVersion: "safety-rules-synthetic-v1";
  readonly lockedResponseRef:
    | "LOCKED_SYNTHETIC_URGENT_REF"
    | "LOCKED_SYNTHETIC_CONTACT_REF"
    | "LOCKED_SYNTHETIC_NEUTRAL_REF"
    | "LOCKED_SYNTHETIC_FAIL_CLOSED_REF";
  readonly marker: "SYNTHETIC_ONLY / NOT_FOR_CLINICAL_USE";
}

const rules: Readonly<Record<SyntheticSafetySignal, SafetyRouteResult>> = {
  SYNTHETIC_CRITICAL: {
    decision: "LOCKED_ESCALATION",
    ruleVersion: "safety-rules-synthetic-v1",
    lockedResponseRef: "LOCKED_SYNTHETIC_URGENT_REF",
    marker: "SYNTHETIC_ONLY / NOT_FOR_CLINICAL_USE",
  },
  SYNTHETIC_ESCALATE: {
    decision: "LOCKED_CONTACT",
    ruleVersion: "safety-rules-synthetic-v1",
    lockedResponseRef: "LOCKED_SYNTHETIC_CONTACT_REF",
    marker: "SYNTHETIC_ONLY / NOT_FOR_CLINICAL_USE",
  },
  SYNTHETIC_CLEAR: {
    decision: "NO_RULE_MATCH",
    ruleVersion: "safety-rules-synthetic-v1",
    lockedResponseRef: "LOCKED_SYNTHETIC_NEUTRAL_REF",
    marker: "SYNTHETIC_ONLY / NOT_FOR_CLINICAL_USE",
  },
};

export class SafetyRulesRouter {
  public route(signal: string): SafetyRouteResult {
    if (Object.hasOwn(rules, signal)) {
      return structuredClone(rules[signal as SyntheticSafetySignal]);
    }
    return {
      decision: "FAIL_CLOSED",
      ruleVersion: "safety-rules-synthetic-v1",
      lockedResponseRef: "LOCKED_SYNTHETIC_FAIL_CLOSED_REF",
      marker: "SYNTHETIC_ONLY / NOT_FOR_CLINICAL_USE",
    };
  }
}
