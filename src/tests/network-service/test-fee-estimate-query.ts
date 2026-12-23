import { describe, before, after, it } from "mocha";
import { assert, expect } from "chai";

import { JSONRPCRequest } from "@services/Client";
import { setOperator } from "@helpers/setup-tests";
import {
  generateEd25519PrivateKey,
  generateEd25519PublicKey,
} from "@helpers/key";
import { getNewFungibleTokenId } from "@helpers/token";
import { setTimeout as delay } from "node:timers/promises";
import { ErrorStatusCodes } from "@enums/error-status-codes";

/**
 * Sum a fee component (base + extras subtotals). All values arrive as
 * stringified Longs from the JSON-RPC server.
 */
const componentTotal = (component: {
  base: string;
  extras: { subtotal: string }[];
}): bigint => {
  return (
    BigInt(component.base) +
    component.extras.reduce((sum, extra) => sum + BigInt(extra.subtotal), 0n)
  );
};

const toNumber = (value: bigint | string): number => Number(value);

const expectComponentShape = (component: any) => {
  expect(component).to.have.property("base");
  expect(component).to.have.property("extras");
  expect(component.extras).to.be.an("array");
};

const expectEstimateShape = (response: any) => {
  expect(response).to.have.property("highVolumeMultiplier");
  expect(response).to.have.property("networkFee");
  expect(response).to.have.property("nodeFee");
  expect(response).to.have.property("serviceFee");
  expect(response).to.have.property("total");

  expect(response.networkFee).to.have.property("multiplier");
  expect(response.networkFee).to.have.property("subtotal");

  expectComponentShape(response.nodeFee);
  expectComponentShape(response.serviceFee);
};

const expectChunkedEstimate = (single: any, chunked: any, chunks: number) => {
  expectEstimateShape(single);
  expectEstimateShape(chunked);

  const nodeTotal = componentTotal(chunked.nodeFee);
  // Each chunk carries the same payload size and signers as the control.
  // Allow extra overhead for chunk metadata. Compare the full node component
  // because SDKs can fold the extras into the aggregate base.
  const minimum = componentTotal(single.nodeFee) * BigInt(chunks);
  assert.isTrue(minimum > 0n, "Expected a positive single-chunk node fee");
  assert.isTrue(
    nodeTotal >= minimum,
    `Expected node fees for all ${chunks} chunks`,
  );

  const networkTotal = nodeTotal * BigInt(chunked.networkFee.multiplier);
  assert.strictEqual(BigInt(chunked.networkFee.subtotal), networkTotal);
  assert.strictEqual(
    BigInt(chunked.total),
    nodeTotal + networkTotal + componentTotal(chunked.serviceFee),
  );
};

const expectInputError = (error: any, field: RegExp, reason: RegExp) => {
  expect(error.code).to.equal(ErrorStatusCodes.INTERNAL_ERROR);
  const message = [error.message, error.data?.message]
    .filter(Boolean)
    .join(" ");
  expect(message).to.match(field);
  expect(message).to.match(reason);
};

// Missing implementations must fail this suite instead of appearing green as pending.
const requestFeeEstimate = (
  context: Mocha.Context,
  params: object,
  signal?: AbortSignal,
) => {
  const requiredContext = Object.create(context);
  requiredContext.skip = () => {
    throw Object.assign(new Error("executeFeeEstimateQuery is required"), {
      code: -32601,
    });
  };
  return JSONRPCRequest(
    requiredContext,
    "executeFeeEstimateQuery",
    params,
    signal,
  );
};

/**
 * Tests for FeeEstimateQuery (HIP-1261).
 */
describe("FeeEstimateQuery", function () {
  this.timeout(60000);

  before(async function () {
    // The mirror's rest-java rebuilds its fee calculator 10 minutes after it
    // starts, and this suite can start about a minute after it. 12 minutes of
    // probing covers that boot gap; 10 minutes ended right at the refresh.
    this.timeout(780000);
    // Share one deadline across setup, in-flight HTTP requests and retry delays.
    const signal = AbortSignal.timeout(720000);
    await setOperator(
      this,
      process.env.OPERATOR_ACCOUNT_ID as string,
      process.env.OPERATOR_ACCOUNT_PRIVATE_KEY as string,
      process.env.MIRROR_NODE_REST_JAVA_URL,
      signal,
    );
    let lastStartupError;
    while (!signal.aborted) {
      try {
        await requestFeeEstimate(
          this,
          {
            mode: "INTRINSIC",
            transactionType: "TransferCrypto",
            transactionParams: validTransferParams(),
          },
          signal,
        );
        return;
      } catch (error: any) {
        if (signal.aborted && lastStartupError) {
          break;
        }
        // Mocha prints only message, so preserve the server's diagnostic.
        const reason = error.data?.message ?? error.message;
        if (error.data?.message) {
          error.message = error.message
            ? `${error.message}: ${reason}`
            : reason;
        }
        if (
          error.code !== ErrorStatusCodes.INTERNAL_ERROR ||
          !/Unknown transaction type/i.test(reason)
        ) {
          throw error;
        }
        lastStartupError = error;
      }
      try {
        await delay(5000, undefined, { signal });
      } catch (error) {
        if (!signal.aborted) {
          throw error;
        }
      }
    }
    throw lastStartupError ?? signal.reason;
  });

  after(async function () {
    await JSONRPCRequest(this, "reset", {
      sessionId: this.sessionId,
    });
  });

  // Reusable transfer params: a no-op self-transfer of 1 hbar.
  const validTransferParams = () => ({
    transfers: [
      {
        hbar: {
          accountId: process.env.OPERATOR_ACCOUNT_ID as string,
          amount: "-100000000",
        },
      },
      {
        hbar: {
          accountId: process.env.OPERATOR_ACCOUNT_ID as string,
          amount: "100000000",
        },
      },
    ],
  });

  describe("FeeEstimateQuery", function () {
    it("(#1) Estimate fees with STATE mode", async function () {
      const response = await requestFeeEstimate(this, {
        mode: "STATE",
        transactionType: "TransferCrypto",
        transactionParams: validTransferParams(),
      });

      expectEstimateShape(response);
      expect(toNumber(response.total)).to.be.greaterThan(0);
      expect(response.networkFee.multiplier).to.be.at.least(0);
    });

    it("(#2) Estimate fees with INTRINSIC mode", async function () {
      const response = await requestFeeEstimate(this, {
        mode: "INTRINSIC",
        transactionType: "TransferCrypto",
        transactionParams: validTransferParams(),
      });

      expectEstimateShape(response);
      expect(toNumber(response.total)).to.be.at.least(0);
    });

    it("(#3) Omit mode — defaults to INTRINSIC", async function () {
      const defaultResponse = await requestFeeEstimate(this, {
        transactionType: "TransferCrypto",
        transactionParams: validTransferParams(),
      });

      const intrinsicResponse = await requestFeeEstimate(this, {
        mode: "INTRINSIC",
        transactionType: "TransferCrypto",
        transactionParams: validTransferParams(),
      });

      expectEstimateShape(defaultResponse);
      expectEstimateShape(intrinsicResponse);
      for (const field of [
        "highVolumeMultiplier",
        "networkFee",
        "nodeFee",
        "serviceFee",
        "total",
      ]) {
        expect(defaultResponse[field], field).to.deep.equal(
          intrinsicResponse[field],
        );
      }
    });

    it("(#4) Invalid mode string", async function () {
      try {
        await requestFeeEstimate(this, {
          mode: "INVALID",
          transactionType: "TransferCrypto",
          transactionParams: validTransferParams(),
        });
      } catch (error: any) {
        expectInputError(error, /mode/i, /invalid|unsupported|must be/i);
        return;
      }
      assert.fail("Should throw an error for invalid mode");
    });

    it("(#5) STATE total >= INTRINSIC × 0.9", async function () {
      const stateResponse = await requestFeeEstimate(this, {
        mode: "STATE",
        transactionType: "TransferCrypto",
        transactionParams: validTransferParams(),
      });

      const intrinsicResponse = await requestFeeEstimate(this, {
        mode: "INTRINSIC",
        transactionType: "TransferCrypto",
        transactionParams: validTransferParams(),
      });

      // STATE typically equals or exceeds INTRINSIC because it can include
      // state-dependent costs. Allow a small downward variance.
      const stateTotal = BigInt(stateResponse.total);
      const intrinsicTotal = BigInt(intrinsicResponse.total);
      expect(stateTotal * 10n >= intrinsicTotal * 9n).to.equal(true);
    });

    it("(#6) Estimate fees for TokenCreate", async function () {
      const response = await requestFeeEstimate(this, {
        mode: "STATE",
        transactionType: "TokenCreate",
        transactionParams: {
          name: "FeeEstimateToken",
          symbol: "FEE",
          treasuryAccountId: process.env.OPERATOR_ACCOUNT_ID,
          adminKey: process.env.OPERATOR_ACCOUNT_PRIVATE_KEY,
        },
      });

      expectEstimateShape(response);
      expect(toNumber(response.total)).to.be.at.least(0);
    });

    it("(#7) Estimate fees for TokenMint", async function () {
      const tokenId = await getNewFungibleTokenId(this);

      const response = await requestFeeEstimate(this, {
        mode: "STATE",
        transactionType: "TokenMint",
        transactionParams: {
          tokenId,
          amount: "100",
        },
      });

      expectEstimateShape(response);
      expect(toNumber(response.total)).to.be.at.least(0);
    });

    it("(#8) Estimate fees for TopicCreate", async function () {
      const response = await requestFeeEstimate(this, {
        mode: "STATE",
        transactionType: "TopicCreate",
        transactionParams: {
          adminKey: process.env.OPERATOR_ACCOUNT_PRIVATE_KEY,
          autoRenewPeriod: "7776000",
        },
      });

      expectEstimateShape(response);
      expect(toNumber(response.total)).to.be.at.least(0);
    });

    it("(#9) Estimate fees for ContractCreate", async function () {
      const response = await requestFeeEstimate(this, {
        mode: "STATE",
        transactionType: "ContractCreate",
        transactionParams: {
          // Minimal stub bytecode — fee estimation does not execute it.
          initcode: "6080604052",
          gas: "100000",
        },
      });

      expectEstimateShape(response);
      expect(toNumber(response.total)).to.be.at.least(0);
    });

    it("(#10) Estimate fees for FileCreate", async function () {
      const privateKey = await generateEd25519PrivateKey(this);
      const publicKey = await generateEd25519PublicKey(this, privateKey);

      const response = await requestFeeEstimate(this, {
        mode: "STATE",
        transactionType: "FileCreate",
        transactionParams: {
          keys: [publicKey],
          contents: "fee-estimate-file-contents",
        },
      });

      expectEstimateShape(response);
      expect(toNumber(response.total)).to.be.at.least(0);
    });

    it("(#11) Aggregate fees for FileAppend with multiple chunks", async function () {
      const privateKey = await generateEd25519PrivateKey(this);
      const publicKey = await generateEd25519PublicKey(this, privateKey);

      // Create a file we can append to.
      const fileResponse = await JSONRPCRequest(this, "createFile", {
        keys: [publicKey],
        contents: "fee-estimate-base-file",
        commonTransactionParams: {
          signers: [privateKey],
        },
      });
      const fileId = fileResponse.fileId;

      const chunkSize = 1024;
      const chunk = "x".repeat(chunkSize);
      const estimateAppend = (contents: string, maxChunks: number) =>
        requestFeeEstimate(this, {
          mode: "STATE",
          transactionType: "FileAppend",
          transactionParams: {
            fileId,
            contents,
            chunkSize,
            maxChunks,
            commonTransactionParams: {
              signers: [privateKey],
            },
          },
        });

      const single = await estimateAppend(chunk, 1);
      const chunks = 5;
      const chunked = await estimateAppend(chunk.repeat(chunks), chunks);
      expectChunkedEstimate(single, chunked, chunks);
    });

    it("(#12) Aggregate fees for TopicMessageSubmit with single chunk", async function () {
      const topicResponse = await JSONRPCRequest(this, "createTopic", {
        adminKey: process.env.OPERATOR_ACCOUNT_PRIVATE_KEY,
        autoRenewPeriod: "7776000",
      });
      const topicId = topicResponse.topicId;

      const response = await requestFeeEstimate(this, {
        mode: "STATE",
        transactionType: "TopicMessageSubmit",
        transactionParams: {
          topicId,
          message: "fee-estimate-single-chunk",
          chunkSize: 1024,
          maxChunks: 1,
        },
      });

      expectEstimateShape(response);
      expect(toNumber(response.total)).to.be.at.least(0);
    });

    it("(#13) Aggregate fees for TopicMessageSubmit with multiple chunks", async function () {
      const topicResponse = await JSONRPCRequest(this, "createTopic", {
        adminKey: process.env.OPERATOR_ACCOUNT_PRIVATE_KEY,
        autoRenewPeriod: "7776000",
      });
      const topicId = topicResponse.topicId;

      const chunkSize = 256;
      const chunk = "y".repeat(chunkSize);
      const estimateMessage = (message: string, maxChunks: number) =>
        requestFeeEstimate(this, {
          mode: "STATE",
          transactionType: "TopicMessageSubmit",
          transactionParams: { topicId, message, chunkSize, maxChunks },
        });

      const single = await estimateMessage(chunk, 1);
      const chunks = 8;
      const chunked = await estimateMessage(chunk.repeat(chunks), chunks);
      expectChunkedEstimate(single, chunked, chunks);
    });

    it("(#14) Missing transactionType", async function () {
      try {
        await requestFeeEstimate(this, {
          mode: "STATE",
          transactionParams: validTransferParams(),
        });
      } catch (error: any) {
        expectInputError(
          error,
          /transaction[ _-]?type/i,
          /missing|requir|must (be|provide)/i,
        );
        return;
      }
      assert.fail("Should throw an error when transactionType is missing");
    });

    it("(#15) Unsupported transactionType", async function () {
      try {
        await requestFeeEstimate(this, {
          mode: "STATE",
          transactionType: "UnknownTx",
          transactionParams: {},
        });
      } catch (error: any) {
        expectInputError(
          error,
          /transaction[ _-]?type|UnknownTx/i,
          /unsupported|unknown transaction|not supported/i,
        );
        return;
      }
      assert.fail("Should throw an error for unsupported transactionType");
    });

    it("(#16) Malformed inner transaction", async function () {
      try {
        await requestFeeEstimate(this, {
          mode: "STATE",
          transactionType: "TransferCrypto",
          transactionParams: {},
        });
      } catch (error: any) {
        expect(error.code).to.equal(ErrorStatusCodes.INTERNAL_ERROR);
        return;
      }
      assert.fail("Should throw an error for a malformed transaction");
    });

    it("(#17) network.subtotal == (node.base + sum(node.extras.subtotal)) * network.multiplier", async function () {
      const response = await requestFeeEstimate(this, {
        mode: "STATE",
        transactionType: "TransferCrypto",
        transactionParams: validTransferParams(),
      });

      const aggregatedNodeTotal = componentTotal(response.nodeFee);
      const expectedNetworkSubtotal =
        aggregatedNodeTotal * BigInt(response.networkFee.multiplier);

      expect(BigInt(response.networkFee.subtotal).toString()).to.equal(
        expectedNetworkSubtotal.toString(),
      );
    });

    it("(#18) total == network.subtotal + node component + service component", async function () {
      const response = await requestFeeEstimate(this, {
        mode: "STATE",
        transactionType: "TransferCrypto",
        transactionParams: validTransferParams(),
      });

      const expectedTotal =
        BigInt(response.networkFee.subtotal) +
        componentTotal(response.nodeFee) +
        componentTotal(response.serviceFee);

      expect(BigInt(response.total).toString()).to.equal(
        expectedTotal.toString(),
      );
    });

    it("(#19) highVolumeThrottle=5000 surfaces highVolumeMultiplier", async function () {
      const response = await requestFeeEstimate(this, {
        mode: "STATE",
        transactionType: "TransferCrypto",
        transactionParams: validTransferParams(),
        highVolumeThrottle: 5000,
      });

      expectEstimateShape(response);
      expect(toNumber(response.highVolumeMultiplier)).to.be.at.least(1);
    });

    it("(#20) highVolumeThrottle out of range", async function () {
      try {
        await requestFeeEstimate(this, {
          mode: "STATE",
          transactionType: "TransferCrypto",
          transactionParams: validTransferParams(),
          highVolumeThrottle: 99999,
        });
      } catch (error: any) {
        expectInputError(error, /throttle/i, /range|between|10000|exceed/i);
        return;
      }
      assert.fail("Should throw an error for out-of-range highVolumeThrottle");
    });
  });
});
