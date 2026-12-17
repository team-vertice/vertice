import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import {
  CentralAuthorizeError,
  createCentralAuthorize,
} from "./central-authorize.js";

const verifier = "a-verifier-that-stays-on-the-community-server";
const challenge = Buffer.from(
  createHash("sha256").update(verifier).digest(),
).toString("base64url");
const params = {
  target: "srv_ABCDEFGHIJ",
  subject: "central-account-1",
  username: "ana",
  name: "Ana",
  picture: "/avatar/ana.png",
  challenge,
  origin: "https://community.example",
};

test("issues a code bound to the target and redeems it once with the verifier", () => {
  const authorize = createCentralAuthorize({ now: () => 100 });
  const { code, expiresAt } = authorize.authorize(params);
  assert.equal(expiresAt, 100 + 2 * 60 * 1000);
  assert.equal(authorize.size(), 1);

  const grant = authorize.redeem({
    code,
    verifier,
    target: "srv_ABCDEFGHIJ",
  });
  assert.equal(grant.subject, "central-account-1");
  assert.equal(grant.username, "ana");
  assert.equal(grant.name, "Ana");
  assert.equal(grant.picture, "/avatar/ana.png");
  assert.equal(grant.origin, "https://community.example");
  assert.equal(authorize.size(), 0);
  assert.throws(
    () => authorize.redeem({ code, verifier, target: "srv_ABCDEFGHIJ" }),
    (error) =>
      error instanceof CentralAuthorizeError && error.reason === "expired",
  );
});

test("a wrong verifier burns the code instead of allowing guesses", () => {
  const authorize = createCentralAuthorize({ now: () => 100 });
  const { code } = authorize.authorize(params);
  assert.throws(
    () => authorize.redeem({ code, verifier: "wrong", target: params.target }),
    (error) =>
      error instanceof CentralAuthorizeError && error.reason === "verifier",
  );
  assert.throws(
    () => authorize.redeem({ code, verifier, target: params.target }),
    (error) =>
      error instanceof CentralAuthorizeError && error.reason === "expired",
  );
});

test("a code for one community cannot be redeemed by another", () => {
  const authorize = createCentralAuthorize({ now: () => 100 });
  const { code } = authorize.authorize(params);
  assert.throws(
    () => authorize.redeem({ code, verifier, target: "srv_ZZZZZZZZZZ" }),
    (error) =>
      error instanceof CentralAuthorizeError && error.reason === "audience",
  );
});

test("rejects invalid targets, challenges and origins", () => {
  const authorize = createCentralAuthorize({ now: () => 100 });
  assert.throws(() => authorize.authorize({ ...params, target: "other" }));
  assert.throws(() => authorize.authorize({ ...params, challenge: "short" }));
  assert.throws(() => authorize.authorize({ ...params, origin: "not a URL" }));
});

test("codes expire", () => {
  let clock = 100;
  const authorize = createCentralAuthorize({ ttlMs: 1000, now: () => clock });
  const { code } = authorize.authorize(params);
  clock += 1001;
  assert.throws(
    () => authorize.redeem({ code, verifier, target: params.target }),
    (error) =>
      error instanceof CentralAuthorizeError && error.reason === "expired",
  );
  assert.equal(authorize.size(), 0);
});
