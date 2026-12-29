const { test } = require("node:test");
const assert = require("node:assert/strict");
const client = require("../../src/services/Client");
const { setOperator } = require("../../src/utils/helpers/setup-tests");

test("setup sends the mirror REST base only when enabled and keeps gRPC separate", async (t) => {
  const original = process.env;
  t.after(() => {
    process.env = original;
  });
  process.env = {
    ...original,
    MIRROR_NETWORK: "127.0.0.1:5600",
    MIRROR_NODE_REST_URL: "http://127.0.0.1:5551/",
  };
  delete process.env.TCK_SETUP_MIRROR_REST;
  const rpc = t.mock.method(client, "JSONRPCRequest", async () => {});
  const setup = async (restUrl) => {
    await setOperator({}, "0.0.2", "test-key", restUrl);
    return rpc.mock.calls.at(-1).arguments[2];
  };

  const defaultParams = await setup();
  assert.equal(defaultParams.mirrorNetworkIp, "127.0.0.1:5600");
  assert.ok(!("mirrorNodeRestUrl" in defaultParams));

  const javaRest = "http://127.0.0.1:8084/";
  assert.deepEqual(await setup(javaRest), defaultParams);

  process.env.TCK_SETUP_MIRROR_REST = "true";
  assert.deepEqual(await setup(javaRest), {
    ...defaultParams,
    mirrorNodeRestUrl: "http://127.0.0.1:8084/api/v1",
  });
  assert.deepEqual(await setup(), {
    ...defaultParams,
    mirrorNodeRestUrl: "http://127.0.0.1:5551/api/v1",
  });

  delete process.env.MIRROR_NODE_REST_URL;
  assert.deepEqual(await setup(), defaultParams);
});
