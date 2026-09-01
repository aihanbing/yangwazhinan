import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import {
  isControlledSyntheticId,
  type AuthenticatedPrincipal,
  type SyntheticRelationalApplicationPort,
} from "@yangwa/contracts";

export interface SyntheticHttpAdapter {
  start(): Promise<void>;
  stop(): Promise<void>;
  origin(): string;
}

export interface SyntheticHttpTestDriver {
  interruptNextRevocationResponse(): void;
}

export function createSyntheticLoopbackHttpAdapter(
  application: SyntheticRelationalApplicationPort,
): {
  readonly adapter: SyntheticHttpAdapter;
  readonly testDriver: SyntheticHttpTestDriver;
} {
  let server: Server | undefined;
  let originValue: string | undefined;
  let interruptNextResponse = false;

  const adapter: SyntheticHttpAdapter = Object.freeze({
    start: async (): Promise<void> => {
      if (server !== undefined) return;
      server = createServer((request, response) => {
        void handleRequest(request, response, application, () => {
          const armed = interruptNextResponse;
          interruptNextResponse = false;
          return armed;
        });
      });
      await new Promise<void>((resolve, reject) => {
        server?.once("error", reject);
        server?.listen(0, "127.0.0.1", () => resolve());
      });
      const address = server.address();
      if (address === null || typeof address === "string") {
        throw new Error("SYNTHETIC_HTTP_BIND_FAILED");
      }
      originValue = `http://127.0.0.1:${address.port}`;
    },
    stop: async (): Promise<void> => {
      const current = server;
      server = undefined;
      originValue = undefined;
      if (current === undefined) return;
      await new Promise<void>((resolve, reject) =>
        current.close((error) => (error === undefined ? resolve() : reject(error))),
      );
    },
    origin: (): string => {
      if (originValue === undefined) throw new Error("SYNTHETIC_HTTP_NOT_STARTED");
      return originValue;
    },
  });

  return {
    adapter,
    testDriver: Object.freeze({
      interruptNextRevocationResponse: (): void => {
        interruptNextResponse = true;
      },
    }),
  };
}

async function handleRequest(
  request: IncomingMessage,
  response: ServerResponse,
  application: SyntheticRelationalApplicationPort,
  consumeInterrupt: () => boolean,
): Promise<void> {
  try {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const principal = resolveCredential(request.headers["x-synthetic-credential"]);
    if (principal === undefined) {
      sendError(response, 401, "SYNTHETIC_UNAUTHENTICATED");
      return;
    }

    const revokeMatch = /^\/v0\/synthetic\/consents\/([^/]+)\/revocations$/.exec(url.pathname);
    if (request.method === "POST" && revokeMatch !== null) {
      if (url.search !== "") {
        sendError(response, 400, "SYNTHETIC_REQUEST_INVALID");
        return;
      }
      if (!isJsonContentType(request.headers["content-type"])) {
        sendError(response, 415, "SYNTHETIC_UNSUPPORTED_MEDIA_TYPE");
        return;
      }
      const body = await readStrictEmptyObject(request);
      if (!body) {
        sendError(response, 400, "SYNTHETIC_REQUEST_INVALID");
        return;
      }
      const grantId = decodePathSegment(revokeMatch[1] ?? "");
      if (grantId === undefined || !isControlledSyntheticId(grantId)) {
        sendError(response, 400, "SYNTHETIC_REQUEST_INVALID");
        return;
      }
      const result = await application.revokeConsent({
        grantId,
        principal,
        traceId: serverTraceId(),
      });
      if (consumeInterrupt()) {
        request.socket.destroy();
        return;
      }
      sendJson(response, 200, result);
      return;
    }

    const readMatch = /^\/v0\/synthetic\/subjects\/([^/]+)\/contents\/([^/]+)$/.exec(url.pathname);
    if (request.method === "GET" && readMatch !== null) {
      if (
        [...url.searchParams.keys()].some((key) => key !== "consentVersion") ||
        url.searchParams.getAll("consentVersion").length !== 1
      ) {
        sendError(response, 400, "SYNTHETIC_REQUEST_INVALID");
        return;
      }
      const subjectId = decodePathSegment(readMatch[1] ?? "");
      const contentId = decodePathSegment(readMatch[2] ?? "");
      const versionText = url.searchParams.get("consentVersion") ?? "";
      const consentVersion = Number(versionText);
      if (
        subjectId === undefined ||
        contentId === undefined ||
        !isControlledSyntheticId(subjectId) ||
        !isControlledSyntheticId(contentId) ||
        !/^\d+$/.test(versionText) ||
        !Number.isSafeInteger(consentVersion) ||
        consentVersion < 1
      ) {
        sendError(response, 400, "SYNTHETIC_REQUEST_INVALID");
        return;
      }
      const result = await application.readAuthorizedResource({
        subjectId,
        contentId,
        consentVersion,
        principal,
        traceId: serverTraceId(),
      });
      sendJson(response, 200, result);
      return;
    }

    sendError(response, 404, "SYNTHETIC_RESOURCE_NOT_AVAILABLE");
  } catch (error: unknown) {
    const code = error instanceof Error ? error.message : "SYNTHETIC_SERVICE_UNAVAILABLE";
    const mapped = errorResponse(code);
    sendError(response, mapped.status, mapped.code);
  }
}

function isJsonContentType(value: string | string[] | undefined): boolean {
  return (
    typeof value === "string" && /^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(value.trim())
  );
}

function decodePathSegment(value: string): string | undefined {
  try {
    return decodeURIComponent(value);
  } catch {
    return undefined;
  }
}

function resolveCredential(
  value: string | string[] | undefined,
): AuthenticatedPrincipal | undefined {
  if (typeof value !== "string") return undefined;
  const entries: Readonly<Record<string, AuthenticatedPrincipal>> = {
    credential_synthetic_owner: {
      principalReference: "principal_synthetic_owner",
      accountId: "acct_synthetic_owner",
      roles: ["OWNER"],
      assurance: "SYNTHETIC_AAL2",
      traceId: "trace_synthetic_http_owner",
      ownedSubjectIds: ["subject_synthetic_adult_01"],
    },
    credential_synthetic_admin: {
      principalReference: "principal_synthetic_admin",
      accountId: "acct_synthetic_admin",
      roles: ["ADMIN"],
      assurance: "SYNTHETIC_AAL2",
      traceId: "trace_synthetic_http_admin",
      ownedSubjectIds: [],
    },
    credential_synthetic_collaborator: {
      principalReference: "principal_synthetic_collaborator",
      accountId: "acct_synthetic_collaborator",
      roles: ["COLLABORATOR"],
      assurance: "SYNTHETIC_AAL2",
      traceId: "trace_synthetic_http_collaborator",
      ownedSubjectIds: [],
    },
  };
  const principal = entries[value];
  return principal === undefined ? undefined : structuredClone(principal);
}

async function readStrictEmptyObject(request: IncomingMessage): Promise<boolean> {
  let source = "";
  for await (const chunk of request) {
    source += String(chunk);
    if (source.length > 1024) return false;
  }
  try {
    const value: unknown = JSON.parse(source);
    return (
      typeof value === "object" &&
      value !== null &&
      !Array.isArray(value) &&
      Object.keys(value).length === 0
    );
  } catch {
    return false;
  }
}

function errorResponse(code: string): {
  readonly status: 400 | 401 | 403 | 404 | 409 | 503;
  readonly code: string;
} {
  switch (code) {
    case "SYNTHETIC_INPUT_INVALID":
      return { status: 400, code: "SYNTHETIC_REQUEST_INVALID" };
    case "SYNTHETIC_AUTHORIZATION_DENIED":
      return { status: 403, code: "SYNTHETIC_POLICY_DENIED" };
    case "SYNTHETIC_RESOURCE_NOT_AVAILABLE":
      return { status: 404, code: "SYNTHETIC_RESOURCE_NOT_AVAILABLE" };
    case "SYNTHETIC_COMMAND_CONFLICT":
      return { status: 409, code: "SYNTHETIC_COMMAND_CONFLICT" };
    default:
      return { status: 503, code: "SYNTHETIC_SERVICE_UNAVAILABLE" };
  }
}

function sendError(response: ServerResponse, status: number, code: string): void {
  sendJson(response, status, { error: { code } });
}

function sendJson(response: ServerResponse, status: number, value: unknown): void {
  if (response.destroyed) return;
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(value));
}

function serverTraceId(): string {
  return `trace_synthetic_http_${randomUUID().replaceAll("-", "")}`;
}
