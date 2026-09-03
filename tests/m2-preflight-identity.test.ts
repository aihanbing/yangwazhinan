import {
  InMemorySyntheticIdentityReference,
  SyntheticIdentityError,
  type SyntheticIdentityCommand,
} from "@yangwa/m2-preflight-contracts";
import { describe, expect, it } from "vitest";

const command = (overrides: Partial<SyntheticIdentityCommand> = {}): SyntheticIdentityCommand => ({
  commandId: "command_synthetic_bind_alpha",
  action: "BIND",
  accountId: "acct_synthetic_alpha",
  providerReference: "external_synthetic_alpha",
  ...overrides,
});

describe("provider-neutral synthetic identity contract", () => {
  it("binds and unbinds with monotonic authVersion and idempotent commands", () => {
    const identity = new InMemorySyntheticIdentityReference();
    const bind = command();
    expect(identity.execute(bind)).toEqual({ code: "APPLIED", authVersion: 2 });
    expect(identity.execute(bind)).toEqual({ code: "IDEMPOTENT", authVersion: 2 });
    expect(
      identity.execute(command({ commandId: "command_synthetic_unbind_alpha", action: "UNBIND" })),
    ).toEqual({ code: "APPLIED", authVersion: 3 });
    expect(identity.snapshot("acct_synthetic_alpha")).toEqual({
      authVersion: 3,
      bindingCount: 0,
    });
  });

  it("denies binding conflicts without automatically merging accounts", () => {
    const identity = new InMemorySyntheticIdentityReference();
    identity.execute(command());
    expect(
      identity.execute(
        command({
          commandId: "command_synthetic_bind_conflict",
          accountId: "acct_synthetic_beta",
        }),
      ),
    ).toEqual({ code: "CONFLICT", authVersion: 1 });
    expect(identity.snapshot("acct_synthetic_alpha").bindingCount).toBe(1);
    expect(identity.snapshot("acct_synthetic_beta").bindingCount).toBe(0);
  });

  it("recovers only the owning account and synchronously denies old sessions", () => {
    const identity = new InMemorySyntheticIdentityReference();
    identity.execute(command());
    identity.issueSyntheticSession("acct_synthetic_alpha", "session_synthetic_alpha");
    expect(
      identity.execute(
        command({
          commandId: "command_synthetic_recover_alpha",
          action: "RECOVER",
        }),
      ),
    ).toEqual({ code: "APPLIED", authVersion: 3 });
    expect(
      identity.execute(
        command({
          commandId: "command_synthetic_reauth_old",
          action: "REAUTH",
          sessionId: "session_synthetic_alpha",
        }),
      ),
    ).toEqual({
      code: "DENIED",
      authVersion: 3,
    });
  });

  it("denies recovery by a non-owner without exposing provider references", () => {
    const identity = new InMemorySyntheticIdentityReference();
    identity.execute(command());
    const result = identity.execute(
      command({
        commandId: "command_synthetic_recover_denied",
        action: "RECOVER",
        accountId: "acct_synthetic_beta",
      }),
    );
    expect(result).toEqual({ code: "DENIED", authVersion: 1 });
    expect(JSON.stringify(result)).not.toContain("external_synthetic_alpha");
    expect(
      identity.execute(
        command({
          commandId: "command_synthetic_recover_denied",
          action: "RECOVER",
          accountId: "acct_synthetic_beta",
        }),
      ),
    ).toEqual({ code: "DENIED", authVersion: 1 });
  });

  it("rejects reuse of a command id for a different operation", () => {
    const identity = new InMemorySyntheticIdentityReference();
    identity.execute(command());
    expect(() => identity.execute(command({ action: "UNBIND" }))).toThrow(
      "SYNTHETIC_IDENTITY_INVALID_COMMAND",
    );
  });

  it("re-evaluates reauthentication after authVersion changes", () => {
    const identity = new InMemorySyntheticIdentityReference();
    identity.execute(command());
    identity.issueSyntheticSession("acct_synthetic_alpha", "session_synthetic_alpha");
    const reauth = command({
      commandId: "command_synthetic_reauth_alpha",
      action: "REAUTH",
      sessionId: "session_synthetic_alpha",
    });
    expect(identity.execute(reauth).code).toBe("APPLIED");
    identity.execute(command({ commandId: "command_synthetic_recover_alpha", action: "RECOVER" }));
    expect(identity.execute(reauth).code).toBe("DENIED");
  });

  it("rolls back identity mutation on injected failure", () => {
    const identity = new InMemorySyntheticIdentityReference();
    expect(() => identity.execute(command(), { failBeforeCommit: true })).toThrow(
      SyntheticIdentityError,
    );
    expect(identity.snapshot("acct_synthetic_alpha")).toEqual({
      authVersion: 1,
      bindingCount: 0,
    });
    expect(identity.execute(command())).toEqual({ code: "APPLIED", authVersion: 2 });
  });

  it("uses controlled errors that do not echo identifier-like input", () => {
    const identity = new InMemorySyntheticIdentityReference();
    const unsafe = "not-synthetic-input";
    try {
      identity.execute(command({ providerReference: unsafe }));
      throw new Error("EXPECTED_REJECTION");
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(SyntheticIdentityError);
      expect(String(error)).not.toContain(unsafe);
      expect(String(error)).not.toMatch(/credential|secret/i);
    }
  });
});
