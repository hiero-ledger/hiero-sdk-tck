const { test } = require("node:test");
const assert = require("node:assert/strict");
const { PrivateKey } = require("@hashgraph/sdk");
const {
  hasScheduleSignaturePrefix,
  resolvePublicKey,
} = require("../../src/utils/helpers/key");

test("hasScheduleSignaturePrefix matches base64 public_key_prefix for DER, raw, and 0x keys", () => {
  const edKey = PrivateKey.generateED25519();
  const ecKey = PrivateKey.generateECDSA();
  const otherKey = PrivateKey.generateED25519();

  const edPrefix = Buffer.from(
    edKey.publicKey.toBytesRaw().subarray(0, 6),
  ).toString("base64");
  const ecPrefix = Buffer.from(
    ecKey.publicKey.toBytesRaw().subarray(0, 8),
  ).toString("base64");
  const otherPrefix = Buffer.from(
    otherKey.publicKey.toBytesRaw().subarray(0, 6),
  ).toString("base64");

  assert.equal(
    hasScheduleSignaturePrefix(
      [{ public_key_prefix: edPrefix }],
      edKey.publicKey.toStringDer(),
    ),
    true,
  );
  assert.equal(
    hasScheduleSignaturePrefix(
      [{ public_key_prefix: edPrefix }],
      edKey.publicKey.toStringRaw(),
    ),
    true,
  );
  assert.equal(
    hasScheduleSignaturePrefix(
      [{ public_key_prefix: ecPrefix }],
      "0x" + ecKey.publicKey.toStringRaw(),
    ),
    true,
  );
  assert.equal(
    hasScheduleSignaturePrefix(
      [{ public_key_prefix: otherPrefix }],
      edKey.publicKey.toStringDer(),
    ),
    false,
  );
  assert.equal(
    hasScheduleSignaturePrefix(
      [{ public_key_prefix: "" }, {}],
      edKey.publicKey.toStringDer(),
    ),
    false,
  );
  assert.equal(
    hasScheduleSignaturePrefix([], edKey.publicKey.toStringDer()),
    false,
  );
});

test("hasScheduleSignaturePrefix derives public key when given a DER private key", () => {
  const edKey = PrivateKey.generateED25519();
  const ecKey = PrivateKey.generateECDSA();
  const edPrefix = Buffer.from(
    edKey.publicKey.toBytesRaw().subarray(0, 6),
  ).toString("base64");

  assert.equal(
    resolvePublicKey(edKey.toStringDer()).toStringRaw(),
    edKey.publicKey.toStringRaw(),
  );
  assert.equal(
    hasScheduleSignaturePrefix(
      [{ public_key_prefix: edPrefix }],
      edKey.toStringDer(),
    ),
    true,
  );
  assert.equal(
    hasScheduleSignaturePrefix(
      [{ public_key_prefix: edPrefix }],
      ecKey.toStringDer(),
    ),
    false,
  );
});
