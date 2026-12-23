const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { runInNewContext } = require("node:vm");
const ts = require("typescript");

function loadSuite(request, controller = new AbortController()) {
  const tests = new Map();
  const retries = [];
  let before;
  const stubs = {
    mocha: {
      describe: (_name, callback) => callback.call({ timeout() {} }),
      before: (callback) => (before = callback),
      after() {},
      it: (name, callback) => tests.set(name, callback),
    },
    chai: require("chai"),
    "@services/Client": { JSONRPCRequest: request },
    "@helpers/setup-tests": { setOperator: async () => {} },
    "@helpers/key": {
      generateEd25519PrivateKey: async () => "privateKey",
      generateEd25519PublicKey: async () => "publicKey",
    },
    "@helpers/token": {},
    "@enums/error-status-codes": {
      ErrorStatusCodes: { INTERNAL_ERROR: -32603 },
    },
    "node:timers/promises": {
      setTimeout: async (delay) => retries.push(delay),
    },
  };
  const source = readFileSync(
    join(
      __dirname,
      "../../src/tests/network-service/test-fee-estimate-query.ts",
    ),
    "utf8",
  );
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2021,
      esModuleInterop: true,
    },
  }).outputText;
  runInNewContext(compiled, {
    exports: {},
    AbortSignal: {
      timeout(ms) {
        assert.equal(ms, 720000);
        return controller.signal;
      },
    },
    process,
    require(name) {
      assert.ok(Object.hasOwn(stubs, name), `Unexpected dependency: ${name}`);
      return stubs[name];
    },
  });
  return {
    tests,
    retries,
    prepare: () => before.call({ timeout() {} }),
    run: (number) => {
      const name = [...tests.keys()].find((name) =>
        name.startsWith(`(#${number})`),
      );
      assert.ok(name, `Missing case ${number}`);
      return tests
        .get(name)
        .call({ skip: () => assert.fail("Silently skipped") });
    },
  };
}

const estimate = {
  highVolumeMultiplier: "1",
  networkFee: { multiplier: 1, subtotal: "1" },
  nodeFee: { base: "1", extras: [] },
  serviceFee: { base: "1", extras: [] },
  total: "3",
};

test("chunked estimates must cover every requested chunk", async () => {
  for (const [number, transactionType, payloadField, chunkCount] of [
    [11, "FileAppend", "contents", 5],
    [13, "TopicMessageSubmit", "message", 8],
  ]) {
    const loadChunkTest = (aggregate) => {
      const estimates = [];
      const suite = loadSuite(async (_context, method, params) => {
        if (method === "createFile") {
          return { fileId: "0.0.1001" };
        }
        if (method === "createTopic") {
          return { topicId: "0.0.1002" };
        }

        assert.equal(method, "executeFeeEstimateQuery");
        assert.equal(params.transactionType, transactionType);
        const { chunkSize, [payloadField]: payload } = params.transactionParams;
        estimates.push(payload.length / chunkSize);
        return estimates.length === 1 ? estimate : aggregate;
      });
      return { suite, estimates };
    };

    const { suite: firstChunkOnly } = loadChunkTest(estimate);
    await assert.rejects(
      firstChunkOnly.run(number),
      /Expected node fees for all/,
    );

    const { suite: partial } = loadChunkTest({
      ...estimate,
      networkFee: { multiplier: 1, subtotal: "2" },
      nodeFee: { base: "2", extras: [] },
      serviceFee: { base: "2", extras: [] },
      total: "6",
    });
    await assert.rejects(partial.run(number), /Expected node fees for all/);

    const { suite, estimates } = loadChunkTest({
      ...estimate,
      networkFee: { multiplier: 1, subtotal: String(chunkCount) },
      nodeFee:
        transactionType === "FileAppend"
          ? { base: String(chunkCount), extras: [] }
          : { base: "1", extras: [{ subtotal: String(chunkCount - 1) }] },
      serviceFee: { base: String(chunkCount), extras: [] },
      total: String(3 * chunkCount),
    });
    await suite.run(number);
    assert.deepEqual(estimates, [1, chunkCount]);
  }
});

test("malformed transactions must fail even when the server returns an estimate", async () => {
  const suite = loadSuite(async () => estimate);
  await assert.rejects(suite.run(16), /Should throw an error/);
});

test("default mode must match the complete intrinsic breakdown", async () => {
  await loadSuite(async () => estimate).run(3);
  const changed = {
    ...estimate,
    nodeFee: { base: "2", extras: [] },
    serviceFee: { base: "0", extras: [] },
  };
  await assert.rejects(
    loadSuite(async (_, __, params) => (params.mode ? estimate : changed)).run(
      3,
    ),
    /nodeFee/,
  );
});

test("STATE comparison keeps fractional thresholds exact", async () => {
  const compare = (state) =>
    loadSuite(async (_, __, params) => ({
      ...estimate,
      total: params.mode === "STATE" ? state : "15",
    })).run(5);
  await assert.rejects(compare("13"), /expected false to equal true/);
  await compare("14");
});

test("negative cases require the expected code and input-specific reason", async () => {
  for (const [number, message] of [
    [4, "Invalid FeeEstimateQuery mode: INVALID"],
    [14, "executeFeeEstimateQuery requires a transactionType parameter"],
    [15, "Unsupported transactionType for FeeEstimateQuery: UnknownTx"],
    [16, "Internal error"],
    [
      20,
      "Invalid highVolumeThrottle: 99999. Must be an integer in [0, 10000].",
    ],
  ]) {
    for (const error of [
      { message },
      { message: "Internal error", data: { message } },
    ]) {
      await loadSuite(async () => {
        throw { code: -32603, ...error };
      }).run(number);
    }
    if (number !== 16) {
      await assert.rejects(
        loadSuite(async () => {
          throw {
            code: -32603,
            data: {
              message:
                number === 15
                  ? "Mirror unavailable for UnknownTx"
                  : "Mirror unavailable",
            },
          };
        }).run(number),
        /to match/,
      );
    }
    await assert.rejects(
      loadSuite(async () => {
        throw { code: -32001 };
      }).run(number),
      /expected -32001 to equal -32603/,
    );
  }
});

test("missing adapter implementations fail instead of marking tests pending", async () => {
  const suite = loadSuite(async (context) => context.skip());
  await assert.rejects(suite.run(2), /executeFeeEstimateQuery is required/);
});

test("only the known startup race gets the bounded readiness retry", async () => {
  let attempts = 0;
  const suite = loadSuite(async (_context, method, params) => {
    assert.equal(method, "executeFeeEstimateQuery");
    assert.equal(params.mode, "INTRINSIC");
    if (attempts++ === 0) {
      throw { code: -32603, data: { message: "Unknown transaction type" } };
    }
    return estimate;
  });
  await suite.prepare();
  assert.equal(attempts, 2);
  assert.deepEqual(suite.retries, [5000]);
});

test("unrelated failures and missing adapters fail readiness immediately", async () => {
  for (const failure of [
    { code: -32603, message: "bad input" },
    { code: -32601 },
  ]) {
    const suite = loadSuite(async () => {
      throw failure;
    });
    await assert.rejects(suite.prepare(), (error) => error === failure);
    assert.equal(suite.retries.length, 0);
  }
});

test("a different error after the startup race stops readiness immediately", async () => {
  for (const failure of [
    { code: -32603, message: "bad input" },
    { code: -32601 },
  ]) {
    let attempts = 0;
    const suite = loadSuite(async () => {
      if (attempts++ === 0) {
        throw { code: -32603, data: { message: "Unknown transaction type" } };
      }
      throw failure;
    });
    await assert.rejects(suite.prepare(), (error) => error === failure);
    assert.equal(attempts, 2);
    assert.deepEqual(suite.retries, [5000]);
  }
});

test("the shared deadline cancels a slow probe and preserves the last startup reason", async () => {
  const controller = new AbortController();
  const failure = {
    code: -32603,
    message: "Internal error",
    data: { message: "Unknown transaction type" },
  };
  let attempts = 0;
  const suite = loadSuite(async (_context, _method, _params, signal) => {
    assert.equal(signal, controller.signal);
    if (++attempts === 1) throw failure;
    controller.abort();
    throw new Error("canceled");
  }, controller);
  await assert.rejects(suite.prepare(), (error) => error === failure);
  assert.equal(failure.message, "Internal error: Unknown transaction type");
  assert.equal(attempts, 2);
  assert.deepEqual(suite.retries, [5000]);
});
