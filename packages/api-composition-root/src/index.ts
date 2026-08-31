import {
  ConsentGrantService,
  ConsentRevocationService,
  InMemoryConsentRepositoryAdapter,
  InMemorySyntheticPrincipalAuthorizationAdapter,
  PolicyDecisionPoint,
  PolicyEnforcementPoint,
  TransactionalAuditAdapter,
  type RevocationFailurePoint,
} from "@yangwa/authz";
import {
  ContentSnapshotService,
  type ContentFailurePoint,
  type ContentRecord,
  type TaskSnapshot,
  type TaskSnapshotView,
} from "@yangwa/content-snapshot-poc";
import type {
  AuthenticatedPrincipal,
  AuthorizationContext,
  Clock,
  ConsentGrant,
  MinimalAuditEvent,
  PrincipalAuthorizationPort,
} from "@yangwa/contracts";
import {
  InMemoryTransactionalStateAdapter,
  OutboxWorker,
  type OutboxEvent,
} from "@yangwa/outbox-poc";
import { SafetyRulesRouter, type SafetyRouteResult } from "@yangwa/safety-rules-poc";

export interface SyntheticDiagnostics {
  readonly audits: readonly MinimalAuditEvent[];
  readonly outbox: readonly OutboxEvent[];
}

export interface GateAApplicationFacade {
  grantSyntheticConsent(principalReference: string, grant: ConsentGrant): ConsentGrant;
  revokeSyntheticConsent(principalReference: string, grantId: string): ConsentGrant;
  createSyntheticDraft(
    principalReference: string,
    input: {
      contentId: string;
      version: number;
      authorAccountId: string;
      contentRef: string;
    },
  ): ContentRecord;
  approveSyntheticContent(
    principalReference: string,
    contentId: string,
    version: number,
  ): ContentRecord;
  publishSyntheticContent(
    principalReference: string,
    contentId: string,
    version: number,
  ): ContentRecord;
  withdrawSyntheticContent(
    principalReference: string,
    contentId: string,
    version: number,
  ): ContentRecord;
  createSyntheticTaskSnapshot(
    principalReference: string,
    snapshotId: string,
    contentId: string,
  ): TaskSnapshot;
  readPublishedForCollaborator(
    principalReference: string,
    subjectId: string,
    consentVersion: number,
    contentId: string,
  ): ContentRecord | undefined;
  readSyntheticSnapshot(
    principalReference: string,
    snapshotId: string,
  ): TaskSnapshotView | undefined;
  routeSyntheticSafetySignal(signal: string): SafetyRouteResult;
}

export interface GateAWorkerCompositionRoot {
  drainSyntheticNotifications(handler: (event: OutboxEvent) => Promise<void>): Promise<void>;
}

export interface GateATestDriver {
  inspectSyntheticDiagnostics(): SyntheticDiagnostics;
  revokeWithFailure(
    principalReference: string,
    grantId: string,
    failurePoint: RevocationFailurePoint,
  ): ConsentGrant;
  publishWithFailure(
    principalReference: string,
    contentId: string,
    version: number,
    failurePoint: ContentFailurePoint,
  ): ContentRecord;
  withdrawWithFailure(
    principalReference: string,
    contentId: string,
    version: number,
    failurePoint: ContentFailurePoint,
  ): ContentRecord;
}

const SYNTHETIC_PRINCIPALS: readonly AuthenticatedPrincipal[] = [
  {
    principalReference: "principal_synthetic_owner",
    accountId: "acct_synthetic_owner",
    roles: ["OWNER"],
    assurance: "SYNTHETIC_AAL2",
    traceId: "trace_synthetic_owner",
    ownedSubjectIds: ["subject_synthetic_adult_01"],
  },
  {
    principalReference: "principal_synthetic_admin",
    accountId: "acct_synthetic_admin",
    roles: ["ADMIN"],
    assurance: "SYNTHETIC_AAL2",
    traceId: "trace_synthetic_admin",
    ownedSubjectIds: [],
  },
  {
    principalReference: "principal_synthetic_reviewer_one",
    accountId: "acct_synthetic_approver_one",
    roles: ["REVIEWER"],
    assurance: "SYNTHETIC_AAL2",
    traceId: "trace_synthetic_reviewer_one",
    ownedSubjectIds: [],
  },
  {
    principalReference: "principal_synthetic_reviewer_two",
    accountId: "acct_synthetic_approver_two",
    roles: ["REVIEWER"],
    assurance: "SYNTHETIC_AAL2",
    traceId: "trace_synthetic_reviewer_two",
    ownedSubjectIds: [],
  },
  {
    principalReference: "principal_synthetic_collaborator",
    accountId: "acct_synthetic_collaborator",
    roles: ["COLLABORATOR"],
    assurance: "SYNTHETIC_AAL2",
    traceId: "trace_synthetic_collaborator",
    ownedSubjectIds: [],
  },
  {
    principalReference: "principal_synthetic_other_owner",
    accountId: "acct_synthetic_other_owner",
    roles: ["OWNER"],
    assurance: "SYNTHETIC_AAL2",
    traceId: "trace_synthetic_other_owner",
    ownedSubjectIds: ["subject_synthetic_other"],
  },
];

export class GateASpikeCompositionRoot {
  readonly #application: GateAApplicationFacade;
  readonly #workerRoot: GateAWorkerCompositionRoot;
  readonly #testDriver: GateATestDriver;

  public constructor(clock: Clock) {
    const state = new InMemoryTransactionalStateAdapter();
    const principalPort = new InMemorySyntheticPrincipalAuthorizationAdapter(SYNTHETIC_PRINCIPALS);
    const consentRepository = new InMemoryConsentRepositoryAdapter(state);
    const grantService = new ConsentGrantService(state, consentRepository, clock);
    const revocationService = new ConsentRevocationService(state, consentRepository, clock);
    const enforcementPoint = new PolicyEnforcementPoint(
      new PolicyDecisionPoint(consentRepository, 1, clock),
      new TransactionalAuditAdapter(state),
      clock,
    );
    const contentService = new ContentSnapshotService(state, clock);
    const safetyRouter = new SafetyRulesRouter();
    const worker = new OutboxWorker(state, "consumer_synthetic_notification");
    const resolve = (reference: string): AuthenticatedPrincipal => {
      const principal = principalPort.resolve(reference);
      if (principal === undefined) throw new Error("UNAUTHENTICATED_PRINCIPAL");
      return principal;
    };

    this.#application = createApplicationFacade({
      resolve,
      grantService,
      revocationService,
      enforcementPoint,
      contentService,
      safetyRouter,
    });
    this.#workerRoot = Object.freeze({
      drainSyntheticNotifications: async (
        handler: (event: OutboxEvent) => Promise<void>,
      ): Promise<void> => worker.pollOnce(handler),
    });
    this.#testDriver = Object.freeze({
      inspectSyntheticDiagnostics: (): SyntheticDiagnostics => ({
        audits: state.allAudits(),
        outbox: state.allEvents(),
      }),
      revokeWithFailure: (
        principalReference: string,
        grantId: string,
        failurePoint: RevocationFailurePoint,
      ): ConsentGrant =>
        revocationService.revoke({
          principal: resolve(principalReference),
          grantId,
          failurePoint,
        }),
      publishWithFailure: (
        principalReference: string,
        contentId: string,
        version: number,
        failurePoint: ContentFailurePoint,
      ): ContentRecord =>
        contentService.publish(contentId, version, resolve(principalReference), failurePoint),
      withdrawWithFailure: (
        principalReference: string,
        contentId: string,
        version: number,
        failurePoint: ContentFailurePoint,
      ): ContentRecord =>
        contentService.withdraw(contentId, version, resolve(principalReference), failurePoint),
    });
  }

  public applicationFacade(): GateAApplicationFacade {
    return this.#application;
  }

  public workerCompositionRoot(): GateAWorkerCompositionRoot {
    return this.#workerRoot;
  }

  public testDriver(): GateATestDriver {
    return this.#testDriver;
  }
}

function createApplicationFacade(dependencies: {
  readonly resolve: (reference: string) => AuthenticatedPrincipal;
  readonly grantService: ConsentGrantService;
  readonly revocationService: ConsentRevocationService;
  readonly enforcementPoint: PolicyEnforcementPoint;
  readonly contentService: ContentSnapshotService;
  readonly safetyRouter: SafetyRulesRouter;
}): GateAApplicationFacade {
  const {
    resolve,
    grantService,
    revocationService,
    enforcementPoint,
    contentService,
    safetyRouter,
  } = dependencies;
  return Object.freeze({
    grantSyntheticConsent: (principalReference: string, grant: ConsentGrant): ConsentGrant =>
      grantService.grant(resolve(principalReference), grant),
    revokeSyntheticConsent: (principalReference: string, grantId: string): ConsentGrant =>
      revocationService.revoke({
        principal: resolve(principalReference),
        grantId,
      }),
    createSyntheticDraft: (
      principalReference: string,
      input: {
        contentId: string;
        version: number;
        authorAccountId: string;
        contentRef: string;
      },
    ): ContentRecord => contentService.createDraft(resolve(principalReference), input),
    approveSyntheticContent: (
      principalReference: string,
      contentId: string,
      version: number,
    ): ContentRecord => contentService.approve(contentId, version, resolve(principalReference)),
    publishSyntheticContent: (
      principalReference: string,
      contentId: string,
      version: number,
    ): ContentRecord => contentService.publish(contentId, version, resolve(principalReference)),
    withdrawSyntheticContent: (
      principalReference: string,
      contentId: string,
      version: number,
    ): ContentRecord => contentService.withdraw(contentId, version, resolve(principalReference)),
    createSyntheticTaskSnapshot: (
      principalReference: string,
      snapshotId: string,
      contentId: string,
    ): TaskSnapshot =>
      contentService.createTaskSnapshot(snapshotId, contentId, resolve(principalReference)),
    readPublishedForCollaborator: (
      principalReference: string,
      subjectId: string,
      consentVersion: number,
      contentId: string,
    ): ContentRecord | undefined => {
      const principal = resolve(principalReference);
      const context: AuthorizationContext = {
        actorAccountId: principal.accountId,
        subjectId,
        purpose: "SYNTHETIC_COLLABORATION",
        scope: "SYNTHETIC_PUBLISHED_CONTENT",
        action: "read",
        policyVersion: 1,
        consentVersion,
        traceId: principal.traceId,
        resourceType: "CONTENT",
        resourceId: contentId,
      };
      enforcementPoint.enforce(context);
      return contentService.getPublished(contentId);
    },
    readSyntheticSnapshot: (
      principalReference: string,
      snapshotId: string,
    ): TaskSnapshotView | undefined =>
      contentService.readTaskSnapshot(snapshotId, resolve(principalReference)),
    routeSyntheticSafetySignal: (signal: string): SafetyRouteResult => safetyRouter.route(signal),
  });
}

export function createSyntheticPrincipalPortForTests(
  principals: readonly AuthenticatedPrincipal[],
): PrincipalAuthorizationPort {
  return new InMemorySyntheticPrincipalAuthorizationAdapter(principals);
}
