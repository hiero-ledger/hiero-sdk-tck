import { assert, expect } from "chai";

import { JSONRPCRequest } from "@services/Client";
import { MockMirrorRest } from "@helpers/mock-mirror-rest";

const ACCOUNT_ID = "0.0.1001";
const BALANCES_PATH = `/api/v1/balances?account.id=${ACCOUNT_ID}`;

const balancesBody = (tinybars: number) => ({
  timestamp: "1700000000.000000000",
  balances: [{ account: ACCOUNT_ID, balance: tinybars, tokens: [] }],
  links: { next: null },
});

/**
 * Tests for the SDKs' shared mirror REST HTTP transport (hub proposal
 * "HTTP Transport Layer"). The SDK server's mirror REST traffic is routed to
 * a scripted mock through `setup`'s `mirrorNodeRestUrl`, so the tests control
 * status codes and headers and can assert what reached the wire; see
 * docs/test-specifications/mirror-node/MirrorNodeHttpTransport.md.
 */
describe("MirrorNodeHttpTransport", function () {
  let mirror: MockMirrorRest;

  before(async function () {
    mirror = await MockMirrorRest.start();
    await JSONRPCRequest(this, "setup", {
      operatorAccountId: process.env.OPERATOR_ACCOUNT_ID,
      operatorPrivateKey: process.env.OPERATOR_ACCOUNT_PRIVATE_KEY,
      nodeIp: process.env.NODE_IP,
      nodeAccountId: process.env.NODE_ACCOUNT_ID,
      mirrorNetworkIp: process.env.MIRROR_NETWORK,
      mirrorNodeRestUrl: mirror.baseUrl,
    });
  });

  after(async function () {
    try {
      await JSONRPCRequest(this, "reset", {});
    } finally {
      // `mirror` is unset if the fixture failed to start in `before`.
      await mirror?.stop();
    }
  });

  beforeEach(function () {
    mirror.clear();
  });

  // A server that ignores `mirrorNodeRestUrl` sends the call to a real mirror
  // node, and every assertion below would then fail for the wrong reason.
  const assertRoutedToMock = () => {
    assert.isNotEmpty(
      mirror.requests,
      "the SDK server sent no request to the mock mirror node; it must route mirror REST calls to setup's mirrorNodeRestUrl",
    );
  };

  const getBalance = async (context: Mocha.Context) => {
    try {
      return await JSONRPCRequest(context, "getMirrorNodeAccountBalance", {
        accountId: ACCOUNT_ID,
      });
    } catch (error: any) {
      // Only JSON-RPC errors mean the call ran; mocha's skip signal and
      // anything else must propagate untouched.
      if (typeof error?.code === "number") {
        assertRoutedToMock();
      }
      throw error;
    }
  };

  describe("Retry", function () {
    it("(#1) Waits for Retry-After on a 429, then succeeds", async function () {
      mirror.enqueue(
        { status: 429, headers: { "Retry-After": "2" } },
        { status: 200, body: balancesBody(4200) },
      );

      const response = await getBalance(this);

      assertRoutedToMock();
      expect(response.hbars).to.equal("4200");
      expect(
        mirror.requests.map((request) => `${request.method} ${request.path}`),
      ).to.deep.equal([`GET ${BALANCES_PATH}`, `GET ${BALANCES_PATH}`]);

      // Computed backoff before the first retry is at most 250 ms with the
      // default policy, so a wait of about 2 s can only come from the header.
      const waited =
        mirror.requests[1].receivedAt - mirror.requests[0].receivedAt;
      expect(waited).to.be.at.least(1900);
      expect(waited).to.be.below(3500);
    });
  });

  return Promise.resolve();
});
