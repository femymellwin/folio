import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { authorizeUrl, oauthProviders, pkce, redirectUri, safeTenant } from "./oauth.ts";
import { resetKeyCache } from "./secrets.ts";

const realFetch = globalThis.fetch;
before(() => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "folio-oauth-"));
  process.env.FOLIO_DATA_DIR = dir;
  process.env.FOLIO_KEY_FILE = path.join(dir, "secret.key");
  delete process.env.FOLIO_SECRET_KEY;
  process.env.FOLIO_MS_CLIENT_ID = "ms-client";
  process.env.FOLIO_MS_CLIENT_SECRET = "ms-secret";
  delete process.env.FOLIO_ATLASSIAN_CLIENT_ID;
  delete process.env.FOLIO_PUBLIC_URL;
  resetKeyCache();
});
after(() => { globalThis.fetch = realFetch; });

describe("oauth", () => {
  it("only offers providers that are configured", () => {
    assert.deepEqual(oauthProviders(), { microsoft: true, atlassian: false });
    assert.throws(() => authorizeUrl("atlassian", { state: "s", challenge: "c", redirect: "r" }), /not set up/);
  });

  it("builds a PKCE request for Azure DevOps with no secret in the URL", () => {
    const { verifier, challenge, state } = pkce();
    assert.equal(challenge, crypto.createHash("sha256").update(verifier).digest("base64url"));
    const url = new URL(authorizeUrl("microsoft", { state, challenge, redirect: redirectUri("microsoft", "http://localhost:3000"), tenant: "contoso.onmicrosoft.com" }));
    assert.equal(url.host, "login.microsoftonline.com");
    assert.equal(url.pathname, "/contoso.onmicrosoft.com/oauth2/v2.0/authorize");
    assert.equal(url.searchParams.get("code_challenge_method"), "S256");
    assert.equal(url.searchParams.get("redirect_uri"), "http://localhost:3000/api/oauth/microsoft/callback");
    assert.match(url.searchParams.get("scope") ?? "", /499b84ac-1321-427f-aa17-267ca6975798\/user_impersonation/);
    assert.ok(!url.toString().includes("ms-secret"));
  });

  it("validates tenants", () => {
    assert.equal(safeTenant(""), "organizations");
    assert.equal(safeTenant("5ac4936b-1ac4-4e57-9e2b-48673491865e"), "5ac4936b-1ac4-4e57-9e2b-48673491865e");
    assert.throws(() => safeTenant("../evil"), /valid/);
  });

  it("stores sign-in tokens encrypted and refreshes them before they expire", async () => {
    const accounts = await import("./accounts.ts");
    const signed = await accounts.registerAccount({ name: "Scrum Master", email: "sm@example.test", password: "a-long-password-1" });
    const id = signed.account.id;
    await accounts.saveAdoSignIn(id, { tokens: { access: "access-1", refresh: "refresh-1", expiresAt: Date.now() + 60_000 }, tenant: "organizations", orgs: ["Example-Team"], user: "Scrum Master", add: false });
    const disk = fs.readFileSync(path.join(process.env.FOLIO_DATA_DIR!, "folio.json"), "utf8");
    assert.ok(!disk.includes("access-1") && !disk.includes("refresh-1"), "no plaintext tokens on disk");

    const calls: string[] = [];
    globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
      calls.push(String(url));
      assert.match(String(init?.body), /grant_type=refresh_token/);
      assert.match(String(init?.body), /refresh_token=refresh-1/);
      return new Response(JSON.stringify({ access_token: "access-2", refresh_token: "refresh-2", expires_in: 3600 }), { status: 200, headers: { "content-type": "application/json" } });
    }) as typeof fetch;
    const visitor = await accounts.findSession(signed.sessionId);
    assert.equal(calls.length, 1, "expiring within five minutes triggers one refresh");
    assert.equal(visitor?.kind === "account" && visitor.ado?.token, "Bearer access-2");
    await accounts.findSession(signed.sessionId);
    assert.equal(calls.length, 1, "a fresh token is not refreshed again");
  });
});
