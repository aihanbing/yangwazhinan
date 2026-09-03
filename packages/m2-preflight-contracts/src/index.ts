export const SYNTHETIC_IDENTITY_ACTIONS = ["BIND", "UNBIND", "RECOVER", "REAUTH"] as const;
export type SyntheticIdentityAction = (typeof SYNTHETIC_IDENTITY_ACTIONS)[number];

export type SyntheticIdentityResultCode = "APPLIED" | "IDEMPOTENT" | "CONFLICT" | "DENIED";

export interface SyntheticIdentityCommand {
  readonly commandId: string;
  readonly action: SyntheticIdentityAction;
  readonly accountId: string;
  readonly providerReference: string;
  readonly sessionId?: string;
}

export interface SyntheticIdentityResult {
  readonly code: SyntheticIdentityResultCode;
  readonly authVersion: number;
}

interface IdentityAccountState {
  readonly accountId: string;
  authVersion: number;
  readonly providerReferences: Set<string>;
  readonly sessions: Map<string, number>;
}

const SYNTHETIC_ID = /^[a-z]+_synthetic_[a-z0-9_:-]+$/;

function assertSyntheticIdentityCommand(command: SyntheticIdentityCommand): void {
  if (
    !SYNTHETIC_ID.test(command.commandId) ||
    !SYNTHETIC_IDENTITY_ACTIONS.includes(command.action) ||
    !SYNTHETIC_ID.test(command.accountId) ||
    !SYNTHETIC_ID.test(command.providerReference) ||
    (command.sessionId !== undefined && !SYNTHETIC_ID.test(command.sessionId))
  ) {
    throw new SyntheticIdentityError("INVALID_COMMAND");
  }
}

export class SyntheticIdentityError extends Error {
  public constructor(public readonly code: "INVALID_COMMAND" | "INJECTED_FAILURE") {
    super(`SYNTHETIC_IDENTITY_${code}`);
    this.name = "SyntheticIdentityError";
  }
}

export class InMemorySyntheticIdentityReference {
  private accounts = new Map<string, IdentityAccountState>();
  private providerOwners = new Map<string, string>();
  private results = new Map<
    string,
    { readonly fingerprint: string; readonly result: SyntheticIdentityResult }
  >();

  public execute(
    command: SyntheticIdentityCommand,
    options: { readonly failBeforeCommit?: boolean } = {},
  ): SyntheticIdentityResult {
    assertSyntheticIdentityCommand(command);
    const fingerprint = this.commandFingerprint(command);
    const prior = this.results.get(command.commandId);
    if (prior !== undefined && prior.fingerprint !== fingerprint) {
      throw new SyntheticIdentityError("INVALID_COMMAND");
    }
    if (prior !== undefined && command.action !== "REAUTH") {
      return structuredClone({
        ...prior.result,
        code: prior.result.code === "APPLIED" ? "IDEMPOTENT" : prior.result.code,
      });
    }

    const accounts = structuredClone(this.accounts);
    const providerOwners = structuredClone(this.providerOwners);
    const account = accounts.get(command.accountId) ?? {
      accountId: command.accountId,
      authVersion: 1,
      providerReferences: new Set<string>(),
      sessions: new Map<string, number>(),
    };
    accounts.set(command.accountId, account);

    let result: SyntheticIdentityResult;
    switch (command.action) {
      case "BIND": {
        const owner = providerOwners.get(command.providerReference);
        if (owner !== undefined && owner !== command.accountId) {
          result = { code: "CONFLICT", authVersion: account.authVersion };
          break;
        }
        if (account.providerReferences.has(command.providerReference)) {
          result = { code: "IDEMPOTENT", authVersion: account.authVersion };
          break;
        }
        account.providerReferences.add(command.providerReference);
        providerOwners.set(command.providerReference, command.accountId);
        account.authVersion += 1;
        result = { code: "APPLIED", authVersion: account.authVersion };
        break;
      }
      case "UNBIND": {
        const owner = providerOwners.get(command.providerReference);
        if (owner !== undefined && owner !== command.accountId) {
          result = { code: "DENIED", authVersion: account.authVersion };
          break;
        }
        if (!account.providerReferences.has(command.providerReference)) {
          result = { code: "IDEMPOTENT", authVersion: account.authVersion };
          break;
        }
        account.providerReferences.delete(command.providerReference);
        providerOwners.delete(command.providerReference);
        account.authVersion += 1;
        result = { code: "APPLIED", authVersion: account.authVersion };
        break;
      }
      case "RECOVER": {
        const owner = providerOwners.get(command.providerReference);
        if (owner !== command.accountId) {
          result = { code: "DENIED", authVersion: account.authVersion };
          break;
        }
        account.authVersion += 1;
        result = { code: "APPLIED", authVersion: account.authVersion };
        break;
      }
      case "REAUTH": {
        if (command.sessionId === undefined) throw new SyntheticIdentityError("INVALID_COMMAND");
        const issuedVersion = account.sessions.get(command.sessionId);
        result = {
          code: issuedVersion === account.authVersion ? "APPLIED" : "DENIED",
          authVersion: account.authVersion,
        };
        break;
      }
    }

    if (options.failBeforeCommit) throw new SyntheticIdentityError("INJECTED_FAILURE");
    this.accounts = accounts;
    this.providerOwners = providerOwners;
    this.results.set(command.commandId, { fingerprint, result: structuredClone(result) });
    return structuredClone(result);
  }

  public issueSyntheticSession(accountId: string, sessionId: string): number {
    if (!SYNTHETIC_ID.test(accountId) || !SYNTHETIC_ID.test(sessionId)) {
      throw new SyntheticIdentityError("INVALID_COMMAND");
    }
    const account = this.accounts.get(accountId) ?? {
      accountId,
      authVersion: 1,
      providerReferences: new Set<string>(),
      sessions: new Map<string, number>(),
    };
    account.sessions.set(sessionId, account.authVersion);
    this.accounts.set(accountId, account);
    return account.authVersion;
  }

  public snapshot(accountId: string): {
    readonly authVersion: number;
    readonly bindingCount: number;
  } {
    const account = this.accounts.get(accountId);
    return {
      authVersion: account?.authVersion ?? 1,
      bindingCount: account?.providerReferences.size ?? 0,
    };
  }

  private commandFingerprint(command: SyntheticIdentityCommand): string {
    return [
      command.action,
      command.accountId,
      command.providerReference,
      command.sessionId ?? "",
    ].join("::");
  }
}

export const SUBJECT_PURPOSES = ["SYNTHETIC_CARE"] as const;
export const SUBJECT_ACTIONS = ["READ", "WRITE"] as const;
export type SubjectPurpose = (typeof SUBJECT_PURPOSES)[number];
export type SubjectAction = (typeof SUBJECT_ACTIONS)[number];

export interface SubjectAccessContext {
  readonly subjectId: string;
  readonly purpose: SubjectPurpose;
  readonly action: SubjectAction;
  readonly policyVersion: number;
  readonly consentVersion: number;
}

export interface SubjectScopedRecord {
  readonly recordId: string;
  readonly subjectId: string;
  readonly payloadCode: string;
}

export interface SubjectWriteCommand {
  readonly commandId: string;
  readonly context: SubjectAccessContext;
  readonly record: SubjectScopedRecord;
}

export interface SubjectAuditEntry extends SubjectAccessContext {
  readonly commandId: string;
  readonly decision: "ALLOW" | "DENY";
  readonly reason:
    | "COMMITTED"
    | "SUBJECT_MISMATCH"
    | "ACTION_MISMATCH"
    | "VERSION_MISMATCH"
    | "INVALID_CONTEXT";
}

export interface SubjectScopedRepository {
  write(command: SubjectWriteCommand, options?: { readonly failBeforeCommit?: boolean }): void;
  read(context: SubjectAccessContext, recordId: string): SubjectScopedRecord | undefined;
  audits(): readonly SubjectAuditEntry[];
}

export class SubjectScopeDeniedError extends Error {
  public constructor(public readonly reason: SubjectAuditEntry["reason"]) {
    super(`SUBJECT_SCOPE_DENIED_${reason}`);
    this.name = "SubjectScopeDeniedError";
  }
}

export class InMemorySubjectScopedReference implements SubjectScopedRepository {
  private readonly records = new Map<string, SubjectScopedRecord>();
  private readonly processed = new Map<string, string>();
  private auditEntries: SubjectAuditEntry[] = [];

  public constructor(
    private readonly currentPolicyVersion = 1,
    private readonly currentConsentVersion = 1,
  ) {}

  public write(
    command: SubjectWriteCommand,
    options: { readonly failBeforeCommit?: boolean } = {},
  ): void {
    const reason = this.denialReason(command.context, command.record.subjectId, "WRITE", command);
    if (reason !== undefined) {
      this.appendAudit(command.commandId, command.context, "DENY", reason);
      throw new SubjectScopeDeniedError(reason);
    }
    const fingerprint = this.writeFingerprint(command);
    const priorFingerprint = this.processed.get(command.commandId);
    if (priorFingerprint !== undefined) {
      if (priorFingerprint !== fingerprint) {
        this.appendAudit(command.commandId, command.context, "DENY", "INVALID_CONTEXT");
        throw new SubjectScopeDeniedError("INVALID_CONTEXT");
      }
      return;
    }

    const records = structuredClone(this.records);
    const processed = structuredClone(this.processed);
    const audits = structuredClone(this.auditEntries);
    records.set(this.key(command.record.subjectId, command.record.recordId), command.record);
    processed.set(command.commandId, fingerprint);
    audits.push({
      ...command.context,
      commandId: command.commandId,
      decision: "ALLOW",
      reason: "COMMITTED",
    });
    if (options.failBeforeCommit) throw new Error("SYNTHETIC_SUBJECT_WRITE_FAILURE");
    this.records.clear();
    for (const [key, value] of records) this.records.set(key, value);
    this.processed.clear();
    for (const [key, value] of processed) this.processed.set(key, value);
    this.auditEntries = audits;
  }

  public read(context: SubjectAccessContext, recordId: string): SubjectScopedRecord | undefined {
    const reason = this.denialReason(context, context.subjectId, "READ");
    if (reason !== undefined) throw new SubjectScopeDeniedError(reason);
    return structuredClone(this.records.get(this.key(context.subjectId, recordId)));
  }

  public audits(): readonly SubjectAuditEntry[] {
    return structuredClone(this.auditEntries);
  }

  private denialReason(
    context: SubjectAccessContext,
    recordSubjectId: string,
    expectedAction: SubjectAction,
    command?: SubjectWriteCommand,
  ): SubjectAuditEntry["reason"] | undefined {
    if (
      !SYNTHETIC_ID.test(context.subjectId) ||
      !SYNTHETIC_ID.test(recordSubjectId) ||
      !SUBJECT_PURPOSES.includes(context.purpose) ||
      !SUBJECT_ACTIONS.includes(context.action) ||
      !Number.isSafeInteger(context.policyVersion) ||
      !Number.isSafeInteger(context.consentVersion) ||
      (command !== undefined &&
        (!SYNTHETIC_ID.test(command.commandId) ||
          !SYNTHETIC_ID.test(command.record.recordId) ||
          !/^SYNTHETIC_[A-Z0-9_]+$/.test(command.record.payloadCode)))
    ) {
      return "INVALID_CONTEXT";
    }
    if (context.subjectId !== recordSubjectId) return "SUBJECT_MISMATCH";
    if (context.action !== expectedAction) return "ACTION_MISMATCH";
    if (
      context.policyVersion !== this.currentPolicyVersion ||
      context.consentVersion !== this.currentConsentVersion
    ) {
      return "VERSION_MISMATCH";
    }
    return undefined;
  }

  private appendAudit(
    commandId: string,
    context: SubjectAccessContext,
    decision: SubjectAuditEntry["decision"],
    reason: SubjectAuditEntry["reason"],
  ): void {
    this.auditEntries.push({
      subjectId: SYNTHETIC_ID.test(context.subjectId)
        ? context.subjectId
        : "subject_synthetic_redacted",
      purpose: SUBJECT_PURPOSES.includes(context.purpose) ? context.purpose : "SYNTHETIC_CARE",
      action: SUBJECT_ACTIONS.includes(context.action) ? context.action : "WRITE",
      policyVersion: Number.isSafeInteger(context.policyVersion) ? context.policyVersion : 0,
      consentVersion: Number.isSafeInteger(context.consentVersion) ? context.consentVersion : 0,
      commandId: SYNTHETIC_ID.test(commandId) ? commandId : "command_synthetic_redacted",
      decision,
      reason,
    });
  }

  private key(subjectId: string, recordId: string): string {
    return `${subjectId}::${recordId}`;
  }

  private writeFingerprint(command: SubjectWriteCommand): string {
    return JSON.stringify({ context: command.context, record: command.record });
  }
}
