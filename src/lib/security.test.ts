import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { seal, unseal, resetKeyCache, hashSessionId } from "./secrets.ts";

before(() => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "folio-key-"));
  process.env.FOLIO_KEY_FILE = path.join(dir, "secret.key");
  delete process.env.FOLIO_SECRET_KEY;
  resetKeyCache();
});

describe("secrets", () => {
  it("round-trips, binds context, and rejects tampering", () => {
    const sealed = seal("my-pat-value", "ado:acct1");
    assert.ok(!sealed.includes("my-pat-value"));
    assert.equal(unseal(sealed, "ado:acct1"), "my-pat-value");
    assert.equal(unseal(sealed, "ado:acct2"), null, "cannot be replayed under another account");
    const flipped = sealed.slice(0, -2) + (sealed.endsWith("A") ? "B" : "A") + sealed.slice(-1);
    assert.equal(unseal(flipped, "ado:acct1"), null);
    assert.notEqual(seal("x", "c"), seal("x", "c"), "fresh IV every time");
    const mode = fs.statSync(process.env.FOLIO_KEY_FILE!).mode & 0o777;
    assert.equal(mode, 0o600);
  });

  it("accepts an explicit key from the environment", () => {
    process.env.FOLIO_SECRET_KEY = Buffer.alloc(32, 7).toString("base64");
    resetKeyCache();
    const sealed = seal("t", "c");
    assert.equal(unseal(sealed, "c"), "t");
    delete process.env.FOLIO_SECRET_KEY;
    resetKeyCache();
    assert.equal(unseal(sealed, "c"), null, "a different key cannot open it");
  });
});

describe("account credential storage", () => {
  it("never writes tokens or raw session ids to disk and migrates legacy plaintext", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "folio-data-"));
    process.env.FOLIO_DATA_DIR = dir;
    const file = path.join(dir, "folio.json");
    const accounts = await import("./accounts.ts");
    const created = await accounts.registerAccount({ name: "Sam", email: "sam@example.com", password: "long-enough-pw" });
    await accounts.saveJiraKey(created.account.id, { site: "https://acme.atlassian.net", email: "sam@example.com", token: "JIRA-SECRET-123456" });
    await accounts.saveAdoKey(created.account.id, { token: "ADO-SECRET-abcdef", orgs: ["Example-Team"], user: "Sam" });
    const raw = fs.readFileSync(file, "utf8");
    assert.ok(!raw.includes("JIRA-SECRET"), "jira token is encrypted");
    assert.ok(!raw.includes("ADO-SECRET"), "ado token is encrypted");
    assert.ok(!raw.includes(created.sessionId), "session ids are hashed");
    assert.ok(raw.includes(hashSessionId(created.sessionId)));

    const visitor = await accounts.findSession(created.sessionId);
    assert.equal(visitor?.kind === "account" && visitor.jira?.token, "JIRA-SECRET-123456");
    assert.equal(visitor?.kind === "account" && visitor.ado?.token, "ADO-SECRET-abcdef");
    const status = await accounts.connectionStatus(created.account.id);
    assert.ok(!JSON.stringify(status).includes("SECRET"), "status never exposes tokens");

    // Legacy file with a plaintext token is migrated on the next access.
    const legacy = JSON.parse(fs.readFileSync(file, "utf8"));
    legacy.accounts[0].jira = { site: "https://acme.atlassian.net", email: "sam@example.com", token: "LEGACY-PLAIN-999999" };
    fs.writeFileSync(file, JSON.stringify(legacy));
    const again = await accounts.findSession(created.sessionId);
    assert.equal(again?.kind === "account" && again.jira?.token, "LEGACY-PLAIN-999999");
    assert.ok(!fs.readFileSync(file, "utf8").includes("LEGACY-PLAIN"), "plaintext removed from disk");
  });
});
