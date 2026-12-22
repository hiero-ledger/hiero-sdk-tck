const { test } = require("node:test");
const assert = require("node:assert/strict");
const { X509Certificate } = require("node:crypto");
const {
  generateGossipCaCertificate,
} = require("../../src/utils/helpers/gossip-certificate");

const generate = () =>
  new X509Certificate(Buffer.from(generateGossipCaCertificate(), "hex"));

test("generates a valid, self-signed certificate with a unique subject", () => {
  const a = generate();
  const b = generate();

  assert.ok(a.verify(a.publicKey));
  assert.match(a.subject, /^CN=tck-node-[0-9a-f]{16}$/);
  assert.notEqual(a.subject, b.subject);
  assert.equal(a.publicKey.asymmetricKeyDetails.modulusLength, 3072);
  const now = Date.now();
  assert.ok(Date.parse(a.validFrom) <= now && now <= Date.parse(a.validTo));
});
