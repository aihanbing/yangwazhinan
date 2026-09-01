import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createSyntheticLoopbackHttpAdapter } from "@yangwa/http-adapter-poc";
import {
  SqliteSyntheticRelationalAdapter,
  createSyntheticRelationalApplication,
} from "@yangwa/relational-adapter-poc";
import { SYNTHETIC_IDS } from "@yangwa/test-fixtures";
import { afterEach, describe, expect, it } from "vitest";

const directories: string[] = [];
const relationalAdapters: SqliteSyntheticRelationalAdapter[] = [];
const httpAdapters: Array<{ stop(): Promise<void> }> = [];

async function harness() {
  const directory = await mkdtemp(path.join(tmpdir(), "yangwa-http-"));
  directories.push(directory);
  const relational = await SqliteSyntheticRelationalAdapter.open({
    databasePath: path.join(directory, "http-poc.sqlite"),
  });
  relationalAdapters.push(relational);
  relational.testDriver().seedConsent({
    grantId: SYNTHETIC_IDS.grantId,
    subjectId: SYNTHETIC_IDS.subjectId,
    recipientAccountId: SYNTHETIC_IDS.collaboratorAccountId,
  });
  const http = createSyntheticLoopbackHttpAdapter(createSyntheticRelationalApplication(relational));
  httpAdapters.push(http.adapter);
  await http.adapter.start();
  return { relational, ...http };
}

afterEach(async () => {
  for (const adapter of httpAdapters.splice(0)) await adapter.stop();
  for (const adapter of relationalAdapters.splice(0)) adapter.close();
  for (const directory of directories.splice(0)) {
    await rm(directory, { recursive: true, force: true });
  }
});

const credential = (value: string) => ({
  "content-type": "application/json",
  "x-synthetic-credential": value,
});

describe("loopback synthetic HTTP adapter", () => {
  it("binds loopback and rejects missing credentials and unknown schema fields", async () => {
    const { adapter, relational } = await harness();
    expect(adapter.origin()).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    const path = `${adapter.origin()}/v0/synthetic/consents/${SYNTHETIC_IDS.grantId}/revocations`;
    const unauthenticated = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    expect(unauthenticated.status).toBe(401);
    expect(await unauthenticated.json()).toEqual({
      error: { code: "SYNTHETIC_UNAUTHENTICATED" },
    });

    const invalid = await fetch(path, {
      method: "POST",
      headers: credential("credential_synthetic_owner"),
      body: JSON.stringify({
        roles: ["ADMIN"],
        assurance: "SYNTHETIC_AAL2",
        accountId: "acct_synthetic_owner",
        freeText: "synthetic rejected",
      }),
    });
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toEqual({
      error: { code: "SYNTHETIC_REQUEST_INVALID" },
    });
    expect(relational.testDriver().snapshot(SYNTHETIC_IDS.grantId)).toMatchObject({
      consent: { active: true, consentVersion: 1 },
      auditCount: 0,
      outboxCount: 0,
    });
  });

  it("returns controlled 403/404 responses without SQL detail", async () => {
    const { adapter } = await harness();
    const denied = await fetch(
      `${adapter.origin()}/v0/synthetic/consents/${SYNTHETIC_IDS.grantId}/revocations`,
      {
        method: "POST",
        headers: credential("credential_synthetic_collaborator"),
        body: "{}",
      },
    );
    expect(denied.status).toBe(403);
    const deniedBody = await denied.text();
    expect(deniedBody).toContain("SYNTHETIC_POLICY_DENIED");
    expect(deniedBody).not.toMatch(/sqlite|select|table/i);

    const missingDenied = await fetch(
      `${adapter.origin()}/v0/synthetic/consents/grant_synthetic_missing/revocations`,
      {
        method: "POST",
        headers: credential("credential_synthetic_collaborator"),
        body: "{}",
      },
    );
    expect(missingDenied.status).toBe(denied.status);
    expect(await missingDenied.text()).toBe(deniedBody);

    const missing = await fetch(
      `${adapter.origin()}/v0/synthetic/consents/grant_synthetic_missing/revocations`,
      {
        method: "POST",
        headers: credential("credential_synthetic_admin"),
        body: "{}",
      },
    );
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({
      error: { code: "SYNTHETIC_RESOURCE_NOT_AVAILABLE" },
    });
  });

  it("enforces JSON media types and controlled malformed-path errors", async () => {
    const { adapter } = await harness();
    const url = `${adapter.origin()}/v0/synthetic/consents/${SYNTHETIC_IDS.grantId}/revocations`;
    const text = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "text/plain",
        "x-synthetic-credential": "credential_synthetic_owner",
      },
      body: "{}",
    });
    expect(text.status).toBe(415);
    expect(text.headers.get("content-type")).toMatch(/^application\/json/);
    expect(await text.json()).toEqual({
      error: { code: "SYNTHETIC_UNSUPPORTED_MEDIA_TYPE" },
    });

    const missingType = await fetch(url, {
      method: "POST",
      headers: { "x-synthetic-credential": "credential_synthetic_owner" },
    });
    expect(missingType.status).toBe(415);

    const malformed = await fetch(`${adapter.origin()}/v0/synthetic/consents/%ZZ/revocations`, {
      method: "POST",
      headers: credential("credential_synthetic_owner"),
      body: "{}",
    });
    expect(malformed.status).toBe(400);
    expect(await malformed.json()).toEqual({
      error: { code: "SYNTHETIC_REQUEST_INVALID" },
    });
  });

  it("keeps the spike-only OpenAPI success and media contracts explicit", async () => {
    const contract = await readFile(path.resolve("openapi/gate-a-synthetic-v0.yaml"), "utf8");
    expect(contract).toContain("SPIKE_ONLY / EXPERIMENTAL / NOT AN APPROVED PRODUCT API");
    expect(contract).toContain("required: [grantId, consentVersion, active, idempotent]");
    expect(contract).toContain("required: [subjectId, contentId, consentVersion, resourceCode]");
    expect(contract).toContain('"415":');
  });

  it("reads an authorized synthetic resource then synchronously denies the old version", async () => {
    const { adapter } = await harness();
    const readUrl = `${adapter.origin()}/v0/synthetic/subjects/${SYNTHETIC_IDS.subjectId}/contents/${SYNTHETIC_IDS.contentId}?consentVersion=1`;
    const allowed = await fetch(readUrl, {
      headers: credential("credential_synthetic_collaborator"),
    });
    expect(allowed.status).toBe(200);
    expect(await allowed.json()).toMatchObject({
      resourceCode: "SYNTHETIC_RESOURCE_AVAILABLE",
      consentVersion: 1,
    });

    await fetch(`${adapter.origin()}/v0/synthetic/consents/${SYNTHETIC_IDS.grantId}/revocations`, {
      method: "POST",
      headers: credential("credential_synthetic_owner"),
      body: "{}",
    });
    const denied = await fetch(readUrl, {
      headers: credential("credential_synthetic_collaborator"),
    });
    expect(denied.status).toBe(403);
    expect(await denied.json()).toEqual({
      error: { code: "SYNTHETIC_POLICY_DENIED" },
    });
  });

  it("retries idempotently after commit succeeds but the HTTP response is interrupted", async () => {
    const { adapter, testDriver, relational } = await harness();
    const url = `${adapter.origin()}/v0/synthetic/consents/${SYNTHETIC_IDS.grantId}/revocations`;
    testDriver.interruptNextRevocationResponse();
    await expect(
      fetch(url, {
        method: "POST",
        headers: credential("credential_synthetic_owner"),
        body: "{}",
      }),
    ).rejects.toThrow();

    const retry = await fetch(url, {
      method: "POST",
      headers: credential("credential_synthetic_owner"),
      body: "{}",
    });
    expect(retry.status).toBe(200);
    expect(await retry.json()).toEqual({
      grantId: SYNTHETIC_IDS.grantId,
      consentVersion: 2,
      active: false,
      idempotent: true,
    });
    expect(relational.testDriver().snapshot(SYNTHETIC_IDS.grantId)).toMatchObject({
      consent: { active: false, consentVersion: 2 },
      auditCount: 1,
      outboxCount: 1,
      deliveryCount: 1,
    });
  });
});
