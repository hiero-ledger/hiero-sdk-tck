import "dotenv/config";
import { assert, expect } from "chai";

import { JSONRPCRequest } from "@services/Client";

import {
  setOperator,
  setOperatorForExistingSession,
} from "@helpers/setup-tests";
import { generateEd25519PrivateKey } from "@helpers/key";
import { deleteTrackedNodes } from "@helpers/node-registry";
import { generateGossipCaCertificate } from "@helpers/gossip-certificate";

import { ErrorStatusCodes } from "@enums/error-status-codes";
import { toHexString } from "@helpers/verify-contract-tx";

/**
 * Tests for NodeDeleteTransaction
 */

describe("NodeDeleteTransaction", function () {
  // Tests should not take longer than 30 seconds to fully execute.
  this.timeout(30000);

  before(async function () {
    await setOperator(
      this,
      process.env.OPERATOR_ACCOUNT_ID as string,
      process.env.OPERATOR_ACCOUNT_PRIVATE_KEY as string,
    );
  });

  after(async function () {
    // Delete surviving fixture nodes — happy-path deletes untrack themselves,
    // so this only cleans up after failed delete assertions (issue #667).
    await deleteTrackedNodes(this);
    await JSONRPCRequest(this, "reset", {
      sessionId: this.sessionId,
    });
  });

  const createTestAccount = async (context: any) => {
    const accountKey = await generateEd25519PrivateKey(context);
    const accountResponse = await JSONRPCRequest(context, "createAccount", {
      key: accountKey,
    });

    return { accountKey, accountId: accountResponse.accountId };
  };

  const createTestNode = async (adminKey: string, context: any) => {
    const { accountId, accountKey } = await createTestAccount(context);

    const ipv4Address = toHexString(new Uint8Array([127, 0, 0, 1]));
    const createNodeParams = {
      accountId: accountId,
      gossipEndpoints: [
        {
          ipAddressV4: ipv4Address,
          port: 50211,
        },
      ],
      serviceEndpoints: [
        {
          ipAddressV4: ipv4Address,
          port: 50211,
        },
      ],
      gossipCaCertificate: generateGossipCaCertificate(),
      adminKey: adminKey,
      commonTransactionParams: {
        signers: [adminKey, accountKey],
      },
    };

    const response = await JSONRPCRequest(
      context,
      "createNode",
      createNodeParams,
    );
    const nodeId = response.nodeId;

    return { nodeId, adminKey, accountId, accountKey };
  };

  describe("Node ID", function () {
    it("(#1) Deletes a node with valid node ID", async function () {
      const adminKey = process.env.OPERATOR_ACCOUNT_PRIVATE_KEY as string;
      const { nodeId } = await createTestNode(adminKey, this);

      const response = await JSONRPCRequest(this, "deleteNode", {
        nodeId: nodeId,
      });

      expect(response.status).to.equal("SUCCESS");
    });

    it("(#2) Delete a node with invalid node ID", async function () {
      try {
        await JSONRPCRequest(this, "deleteNode", {
          nodeId: "99999",
        });
      } catch (err: any) {
        assert.equal(err.data.status, "INVALID_NODE_ID");
        return;
      }

      assert.fail("Should throw an error");
    });

    it("(#3) Delete a node with no node ID", async function () {
      try {
        await JSONRPCRequest(this, "deleteNode", {});
      } catch (err: any) {
        assert.equal(
          err.code,
          ErrorStatusCodes.INTERNAL_ERROR,
          "Internal error",
        );
        return;
      }

      assert.fail("Should throw an error");
    });

    it("(#4) Delete a node that was already deleted", async function () {
      const adminKey = await generateEd25519PrivateKey(this);
      const { nodeId } = await createTestNode(adminKey, this);

      // First deletion should succeed
      const firstResponse = await JSONRPCRequest(this, "deleteNode", {
        nodeId: nodeId,
        commonTransactionParams: {
          signers: [adminKey],
        },
      });

      expect(firstResponse.status).to.equal("SUCCESS");

      // Second deletion should fail
      try {
        await JSONRPCRequest(this, "deleteNode", {
          nodeId: nodeId,
          commonTransactionParams: {
            signers: [adminKey],
          },
        });
      } catch (err: any) {
        assert.equal(err.data.status, "NODE_DELETED");
        return;
      }

      assert.fail("Should throw an error");
    });

    it("(#5) Delete a node with incorrect private key", async function () {
      const adminKey = await generateEd25519PrivateKey(this);
      const incorrectKey = await generateEd25519PrivateKey(this);
      const { nodeId } = await createTestNode(adminKey, this);

      // Create new operator account, since the treasury account has privileges to delete nodes
      const newOperatorKey = await generateEd25519PrivateKey(this);
      const newOperatorResponse = await JSONRPCRequest(this, "createAccount", {
        key: newOperatorKey,
        initialBalance: "1000000000",
      });
      const newOperatorAccountId = newOperatorResponse.accountId;

      // Set the new account as operator
      await setOperatorForExistingSession(
        this,
        newOperatorAccountId,
        newOperatorKey,
      );

      try {
        await JSONRPCRequest(this, "deleteNode", {
          nodeId: nodeId,
          commonTransactionParams: {
            signers: [incorrectKey], // Using incorrect private key
          },
        });
      } catch (err: any) {
        assert.equal(err.data.status, "INVALID_SIGNATURE", "INVALID_SIGNATURE");
        return;
      } finally {
        await setOperatorForExistingSession(
          this,
          process.env.OPERATOR_ACCOUNT_ID as string,
          process.env.OPERATOR_ACCOUNT_PRIVATE_KEY as string,
        );
      }

      assert.fail("Should throw an error");
    });

    it("(#6) Delete a node with negative node ID", async function () {
      const adminKey = await generateEd25519PrivateKey(this);

      try {
        await JSONRPCRequest(this, "deleteNode", {
          nodeId: "-1",
          commonTransactionParams: {
            signers: [adminKey],
          },
        });
      } catch (err: any) {
        assert.equal(
          err.code,
          ErrorStatusCodes.INTERNAL_ERROR,
          "Internal error",
        );
        return;
      }

      assert.fail("Should throw an error");
    });
  });
});
