import { assert, expect } from "chai";

import { JSONRPCRequest } from "@services/Client";

import { setOperator } from "@helpers/setup-tests";
import { deleteTrackedNodes } from "@helpers/node-registry";
import { generateGossipCaCertificate } from "@helpers/gossip-certificate";
import {
  generateEcdsaSecp256k1PrivateKey,
  generateEcdsaSecp256k1PublicKey,
  generateEd25519PrivateKey,
  generateEd25519PublicKey,
  generateKeyList,
} from "@helpers/key";

import { twoLevelsNestedKeyListParams } from "@constants/key-list";
import { ErrorStatusCodes } from "@enums/error-status-codes";
import { invalidKey } from "@constants/key-type";
import { toHexString } from "@helpers/verify-contract-tx";
/**
 * Tests for NodeUpdateTransaction
 */
describe("NodeUpdateTransaction", function () {
  // Tests should not take longer than 30 seconds to fully execute.
  this.timeout(30000);
  let adminKey: string;
  let ipAddressV4: string;
  let nodeId: string;

  const validAccountId = "0.0.4";

  const createTestAccount = async (context: any) => {
    const accountKey = await generateEd25519PrivateKey(context);
    const accountResponse = await JSONRPCRequest(context, "createAccount", {
      key: accountKey,
    });

    return { accountKey, accountId: accountResponse.accountId };
  };

  const createTestNode = async (adminKey: string, context: any) => {
    const { accountId, accountKey } = await createTestAccount(context);

    const ipAddressV4 = toHexString(new Uint8Array([127, 0, 0, 1]));
    const createNodeParams = {
      accountId: accountId,
      gossipEndpoints: [
        {
          ipAddressV4: ipAddressV4,
          port: 50211,
        },
      ],
      serviceEndpoints: [
        {
          ipAddressV4: ipAddressV4,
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

    return { nodeId, adminKey, accountId, accountKey, ipAddressV4 };
  };

  before(async function () {
    await setOperator(
      this,
      process.env.OPERATOR_ACCOUNT_ID as string,
      process.env.OPERATOR_ACCOUNT_PRIVATE_KEY as string,
    );

    if (!nodeId) {
      const testNodeKey = process.env.OPERATOR_ACCOUNT_PRIVATE_KEY as string;
      const node = await createTestNode(testNodeKey, this);
      nodeId = node.nodeId;
      adminKey = node.adminKey;
      ipAddressV4 = node.ipAddressV4;
    }
  });

  after(async function () {
    // Delete the real address-book entries this suite created (issue #667),
    // while the session and its operator are still alive.
    await deleteTrackedNodes(this);
    await JSONRPCRequest(this, "reset", {
      sessionId: this.sessionId,
    });
  });

  describe("NodeId", function () {
    it("(#1) Updates a node with a valid node ID", async function () {
      const response = await JSONRPCRequest(this, "updateNode", {
        nodeId: nodeId,
        description: "Test description",
      });

      expect(response.status).to.equal("SUCCESS");
    });

    it("(#2) Cannot update a node with an invalid node ID", async function () {
      try {
        await JSONRPCRequest(this, "updateNode", {
          nodeId: "99999",
        });

        assert.fail("Should throw an error");
      } catch (err: any) {
        assert.equal(err.data.status, "INVALID_NODE_ID");
      }
    });

    it("(#3) Cannot update a node without providing a node ID", async function () {
      try {
        await JSONRPCRequest(this, "updateNode", {
          description: "Test description",
        });

        assert.fail("Should throw an error");
      } catch (err: any) {
        assert.equal(
          err.code,
          ErrorStatusCodes.INTERNAL_ERROR,
          "Internal error",
        );
      }
    });

    it("(#4) Cannot update a node with a negative node ID", async function () {
      try {
        await JSONRPCRequest(this, "updateNode", {
          nodeId: "-1",
          commonTransactionParams: {
            signers: [adminKey],
          },
        });

        assert.fail("Should throw an error");
      } catch (err: any) {
        assert.equal(
          err.code,
          ErrorStatusCodes.INTERNAL_ERROR,
          "Internal error",
        );
      }
    });

    it("(#5) Cannot update a node with uint64 max node ID", async function () {
      try {
        await JSONRPCRequest(this, "updateNode", {
          nodeId: "18446744073709551615",
        });

        assert.fail("Should throw an error");
      } catch (err: any) {
        assert.equal(err.data.status, "INVALID_NODE_ID");
      }
    });
  });

  describe("AccountId", function () {
    it.skip("(#1) Updates a node with a valid account ID", async function () {
      const response = await JSONRPCRequest(this, "updateNode", {
        nodeId: nodeId,
        accountId: validAccountId,
      });

      expect(response.status).to.equal("SUCCESS");
    });

    it("(#2) Fails with empty account ID", async function () {
      try {
        await JSONRPCRequest(this, "updateNode", {
          nodeId: nodeId,
          accountId: "",
        });

        assert.fail("Should throw an error");
      } catch (err: any) {
        assert.equal(
          err.code,
          ErrorStatusCodes.INTERNAL_ERROR,
          "Internal error",
        );
      }
    });

    it.skip("(#3) Fails with non-existent account ID", async function () {
      try {
        await JSONRPCRequest(this, "updateNode", {
          nodeId: nodeId,
          accountId: "123.456.789",
        });

        assert.fail("Should throw an error");
      } catch (err: any) {
        assert.equal(err.data.status, "INVALID_NODE_ACCOUNT_ID");
      }
    });

    it("(#4) Fails with invalid account ID", async function () {
      try {
        await JSONRPCRequest(this, "updateNode", {
          nodeId: nodeId,
          accountId: "invalid.account.id",
        });

        assert.fail("Should throw an error");
      } catch (err: any) {
        assert.equal(
          err.code,
          ErrorStatusCodes.INTERNAL_ERROR,
          "Internal error",
        );
      }
    });
  });

  describe("Description", function () {
    it("(#1) Updates a node with a valid description", async function () {
      const description = "Test node description";
      const response = await JSONRPCRequest(this, "updateNode", {
        nodeId: nodeId,
        description: description,
      });

      expect(response.status).to.equal("SUCCESS");
    });

    it("(#2) Updates a node with a description at maximum length (100 characters)", async function () {
      const description = "A".repeat(100);

      const response = await JSONRPCRequest(this, "updateNode", {
        nodeId: nodeId,
        description: description,
      });

      expect(response.status).to.equal("SUCCESS");
    });

    it("(#3) Cannot update a node with a description exceeding maximum length", async function () {
      const description = "A".repeat(101);

      try {
        await JSONRPCRequest(this, "updateNode", {
          nodeId: nodeId,
          description: description,
        });

        assert.fail("Should throw an error");
      } catch (err: any) {
        assert.equal(
          err.code,
          ErrorStatusCodes.INTERNAL_ERROR,
          "Internal error",
        );
      }
    });

    it("(#4) Updates a node with a description containing only whitespace", async function () {
      const description = " ";

      const response = await JSONRPCRequest(this, "updateNode", {
        nodeId: nodeId,
        description: description,
      });

      expect(response.status).to.equal("SUCCESS");
    });

    it("(#5) Updates a node with description containing special characters", async function () {
      const description = "!@#$%^&*()_+-=[]{};':\",./<>?";

      const response = await JSONRPCRequest(this, "updateNode", {
        nodeId: nodeId,
        description: description,
      });

      expect(response.status).to.equal("SUCCESS");
    });

    it("(#6) Updates a node with description containing unicode characters", async function () {
      const description = "测试节点描述 🚀";

      const response = await JSONRPCRequest(this, "updateNode", {
        nodeId: nodeId,
        description: description,
      });

      expect(response.status).to.equal("SUCCESS");
    });

    it("(#7) Updates a node with description exactly 100 ASCII characters", async function () {
      const description = "a".repeat(100);

      const response = await JSONRPCRequest(this, "updateNode", {
        nodeId: nodeId,
        description: description,
      });

      expect(response.status).to.equal("SUCCESS");
    });

    it("(#8) Updates a node with description containing exactly 100 UTF-8 bytes", async function () {
      const description = "🚀".repeat(25);

      const response = await JSONRPCRequest(this, "updateNode", {
        nodeId: nodeId,
        description: description,
      });

      expect(response.status).to.equal("SUCCESS");
    });
  });

  describe("GossipEndpoints", function () {
    it("(#1) Updates a node with valid gossip endpoints", async function () {
      const gossipEndpoints = [
        {
          ipAddressV4,
          port: 50211,
        },
      ];

      const response = await JSONRPCRequest(this, "updateNode", {
        nodeId: nodeId,
        gossipEndpoints: gossipEndpoints,
      });

      expect(response.status).to.equal("SUCCESS");
    });

    it("(#2) Updates a node with gossip endpoints containing domain names", async function () {
      const gossipEndpoints = [
        {
          domainName: "node1.hedera.com",
          port: 50211,
        },
      ];

      const response = await JSONRPCRequest(this, "updateNode", {
        nodeId: nodeId,
        gossipEndpoints: gossipEndpoints,
      });

      expect(response.status).to.equal("SUCCESS");
    });

    it("(#3) Updates a node with multiple valid gossip endpoints", async function () {
      const ipv4Address2 = toHexString(new Uint8Array([127, 0, 0, 2]));
      const gossipEndpoints = [
        {
          ipAddressV4,
          port: 50211,
        },
        {
          ipAddressV4: ipv4Address2,
          port: 50212,
        },
      ];

      const response = await JSONRPCRequest(this, "updateNode", {
        nodeId: nodeId,
        gossipEndpoints: gossipEndpoints,
      });

      expect(response.status).to.equal("SUCCESS");
    });

    it("(#4) Updates a node with maximum gossip endpoints (10)", async function () {
      const gossipEndpoints = Array.from({ length: 10 }, (_, i) => ({
        ipAddressV4: toHexString(new Uint8Array([127, 0, 0, i + 1])),
        port: 50211 + i,
      }));

      const response = await JSONRPCRequest(this, "updateNode", {
        nodeId: nodeId,
        gossipEndpoints: gossipEndpoints,
      });

      expect(response.status).to.equal("SUCCESS");
    });

    it("(#5) Cannot update a node with more than maximum gossip endpoints", async function () {
      const gossipEndpoints = Array.from({ length: 11 }, (_, i) => ({
        ipAddressV4: toHexString(new Uint8Array([127, 0, 0, i + 1])),
        port: 50211 + i,
      }));

      try {
        await JSONRPCRequest(this, "updateNode", {
          nodeId: nodeId,
          gossipEndpoints: gossipEndpoints,
        });

        assert.fail("Should throw an error");
      } catch (err: any) {
        assert.equal(
          err.code,
          ErrorStatusCodes.INTERNAL_ERROR,
          "Internal error",
        );
      }
    });

    it("(#6) Cannot update a node with empty gossip endpoints list", async function () {
      const gossipEndpoints: any[] = [];

      try {
        await JSONRPCRequest(this, "updateNode", {
          nodeId: nodeId,
          gossipEndpoints: gossipEndpoints,
        });

        assert.fail("Should throw an error");
      } catch (err: any) {
        assert.equal(
          err.code,
          ErrorStatusCodes.INTERNAL_ERROR,
          "Internal error",
        );
      }
    });

    it("(#7) Fails with missing port in endpoint", async function () {
      const gossipEndpoints: any = [
        {
          ipAddressV4,
        },
      ];

      try {
        await JSONRPCRequest(this, "updateNode", {
          nodeId: nodeId,
          gossipEndpoints: gossipEndpoints,
        });

        assert.fail("Should throw an error");
      } catch (err: any) {
        assert.equal(err.data.status, "INVALID_ENDPOINT", "Invalid endpoint");
      }
    });

    it("(#8) Fails with both IP and domain in same endpoint", async function () {
      const gossipEndpoints: any = [
        {
          ipAddressV4,
          domainName: "node.example.com",
          port: 50211,
        },
      ];

      try {
        await JSONRPCRequest(this, "updateNode", {
          nodeId: nodeId,
          gossipEndpoints: gossipEndpoints,
        });

        assert.fail("Should throw an error");
      } catch (err: any) {
        assert.equal(
          err.code,
          ErrorStatusCodes.INTERNAL_ERROR,
          "Internal error",
        );
      }
    });

    it("(#9) Fails with invalid IP address format", async function () {
      const gossipEndpoints: any = [
        {
          ipAddressV4: toHexString(new Uint8Array([192, 168, 1])),
          port: 50211,
        },
      ];

      try {
        await JSONRPCRequest(this, "updateNode", {
          nodeId: nodeId,
          gossipEndpoints: gossipEndpoints,
        });

        assert.fail("Should throw an error");
      } catch (err: any) {
        assert.equal(
          err.data.status,
          "INVALID_IPV4_ADDRESS",
          "Invalid IP address",
        );
      }
    });

    // TODO: need to fix in services
    it.skip("(#10) Fails with invalid port number (negative)", async function () {
      const gossipEndpoints: any = [
        {
          ipAddressV4,
          port: -1,
        },
      ];

      try {
        await JSONRPCRequest(this, "updateNode", {
          nodeId: nodeId,
          gossipEndpoints: gossipEndpoints,
          adminKey: adminKey,
          commonTransactionParams: {
            signers: [adminKey],
          },
        });

        assert.fail("Should throw an error");
      } catch (err: any) {
        assert.equal(err.data.status, "INVALID_ENDPOINT", "Invalid endpoint");
      }
    });

    // TODO: need to fix in services
    it.skip("(#11) Fails with invalid port number (too high)", async function () {
      const gossipEndpoints: any = [
        {
          ipAddressV4,
          port: 65536,
        },
      ];

      try {
        await JSONRPCRequest(this, "updateNode", {
          nodeId: nodeId,
          gossipEndpoints: gossipEndpoints,
          adminKey: adminKey,
          commonTransactionParams: {
            signers: [adminKey],
          },
        });

        assert.fail("Should throw an error");
      } catch (err: any) {
        assert.equal(err.data.status, "INVALID_ENDPOINT", "Invalid endpoint");
      }
    });
  });

  describe("ServiceEndpoints", function () {
    it("(#1) Updates a node with valid service endpoints", async function () {
      const serviceEndpoints = [
        {
          ipAddressV4,
          port: 50212,
        },
      ];

      const response = await JSONRPCRequest(this, "updateNode", {
        nodeId: nodeId,
        serviceEndpoints: serviceEndpoints,
        commonTransactionParams: {
          signers: [adminKey],
        },
      });

      expect(response.status).to.equal("SUCCESS");
    });

    it("(#2) Updates a node with multiple valid service endpoints", async function () {
      const ipv4Address2 = toHexString(new Uint8Array([127, 0, 0, 2]));
      const serviceEndpoints = [
        {
          ipAddressV4,
          port: 50212,
        },
        {
          ipAddressV4: ipv4Address2,
          port: 50213,
        },
      ];

      const response = await JSONRPCRequest(this, "updateNode", {
        nodeId: nodeId,
        serviceEndpoints: serviceEndpoints,
        commonTransactionParams: {
          signers: [adminKey],
        },
      });

      expect(response.status).to.equal("SUCCESS");
    });

    it("(#3) Updates a node with maximum service endpoints (8)", async function () {
      const serviceEndpoints = Array.from({ length: 8 }, (_, i) => ({
        ipAddressV4: toHexString(new Uint8Array([127, 0, 0, i + 1])),
        port: 50212 + i,
      }));

      const response = await JSONRPCRequest(this, "updateNode", {
        nodeId: nodeId,
        serviceEndpoints: serviceEndpoints,
        commonTransactionParams: {
          signers: [adminKey],
        },
      });

      expect(response.status).to.equal("SUCCESS");
    });

    it("(#4) Cannot update a node with more than maximum service endpoints", async function () {
      const serviceEndpoints = Array.from({ length: 9 }, (_, i) => ({
        ipAddressV4: `127.0.0.${i + 1}`,
        port: 50212 + i,
      }));

      try {
        await JSONRPCRequest(this, "updateNode", {
          nodeId: nodeId,
          serviceEndpoints: serviceEndpoints,
          commonTransactionParams: {
            signers: [adminKey],
          },
        });

        assert.fail("Should throw an error");
      } catch (err: any) {
        assert.equal(
          err.code,
          ErrorStatusCodes.INTERNAL_ERROR,
          "Internal error",
        );
      }
    });

    it("(#5) Cannot update a node with empty service endpoints list", async function () {
      const serviceEndpoints: any[] = [];

      try {
        await JSONRPCRequest(this, "updateNode", {
          nodeId: nodeId,
          serviceEndpoints: serviceEndpoints,
          commonTransactionParams: {
            signers: [adminKey],
          },
        });

        assert.fail("Should throw an error");
      } catch (err: any) {
        assert.equal(
          err.code,
          ErrorStatusCodes.INTERNAL_ERROR,
          "Internal error",
        );
      }
    });

    it("(#6) Updates a node with service endpoints containing domain names", async function () {
      const serviceEndpoints = [
        {
          domainName: "grpc.hedera.com",
          port: 443,
        },
      ];

      const response = await JSONRPCRequest(this, "updateNode", {
        nodeId: nodeId,
        serviceEndpoints: serviceEndpoints,
        commonTransactionParams: {
          signers: [adminKey],
        },
      });

      expect(response.status).to.equal("SUCCESS");
    });

    it("(#7) Fails with invalid service endpoint (missing port)", async function () {
      const serviceEndpoints: any = [
        {
          ipAddressV4,
        },
      ];

      try {
        await JSONRPCRequest(this, "updateNode", {
          nodeId: nodeId,
          serviceEndpoints: serviceEndpoints,
          commonTransactionParams: {
            signers: [adminKey],
          },
        });

        assert.fail("Should throw an error");
      } catch (err: any) {
        assert.equal(err.data.status, "INVALID_ENDPOINT", "Invalid endpoint");
      }
    });

    it("(#8) Fails with both IP and domain in same service endpoint", async function () {
      const serviceEndpoints: any = [
        {
          ipAddressV4,
          domainName: "service.example.com",
          port: 50212,
        },
      ];

      try {
        await JSONRPCRequest(this, "updateNode", {
          nodeId: nodeId,
          serviceEndpoints: serviceEndpoints,
          commonTransactionParams: {
            signers: [adminKey],
          },
        });

        assert.fail("Should throw an error");
      } catch (err: any) {
        assert.equal(
          err.code,
          ErrorStatusCodes.INTERNAL_ERROR,
          "Internal error",
        );
      }
    });

    it("(#9) Fails with invalid IP address format in service endpoint", async function () {
      const serviceEndpoints: any = [
        {
          ipAddressV4: toHexString(new Uint8Array([192, 168, 1])),
          port: 50212,
        },
      ];

      try {
        await JSONRPCRequest(this, "updateNode", {
          nodeId: nodeId,
          serviceEndpoints: serviceEndpoints,
          commonTransactionParams: {
            signers: [adminKey],
          },
        });

        assert.fail("Should throw an error");
      } catch (err: any) {
        assert.equal(
          err.data.status,
          "INVALID_IPV4_ADDRESS",
          "Invalid IP address",
        );
      }
    });

    // TODO: need to fix in services
    it.skip("(#10) Fails with invalid port number (negative) in service endpoint", async function () {
      const serviceEndpoints: any = [
        {
          ipAddressV4,
          port: -1,
        },
      ];

      try {
        await JSONRPCRequest(this, "updateNode", {
          nodeId: nodeId,
          serviceEndpoints: serviceEndpoints,
          commonTransactionParams: {
            signers: [adminKey],
          },
        });

        assert.fail("Should throw an error");
      } catch (err: any) {
        assert.equal(
          err.code,
          ErrorStatusCodes.INTERNAL_ERROR,
          "Internal error",
        );
      }
    });

    // TODO: need to fix in services
    it.skip("(#11) Fails with invalid port number (too high) in service endpoint", async function () {
      const serviceEndpoints: any = [
        {
          ipAddressV4,
          port: 65536,
        },
      ];

      try {
        await JSONRPCRequest(this, "updateNode", {
          nodeId: nodeId,
          serviceEndpoints: serviceEndpoints,
          commonTransactionParams: {
            signers: [adminKey],
          },
        });

        assert.fail("Should throw an error");
      } catch (err: any) {
        assert.equal(err.data.status, "INVALID_ENDPOINT", "Invalid endpoint");
      }
    });
  });

  describe("GossipCaCertificate", function () {
    it("(#1) Updates a node with a valid gossip CA certificate", async function () {
      const gossipCaCertificate = generateGossipCaCertificate();

      const response = await JSONRPCRequest(this, "updateNode", {
        nodeId: nodeId,
        gossipCaCertificate: gossipCaCertificate,
        commonTransactionParams: {
          signers: [adminKey],
        },
      });

      expect(response.status).to.equal("SUCCESS");
    });

    it("(#2) Cannot update a node with an empty gossip CA certificate", async function () {
      const gossipCaCertificate = "";

      try {
        await JSONRPCRequest(this, "updateNode", {
          nodeId: nodeId,
          gossipCaCertificate: gossipCaCertificate,
          commonTransactionParams: {
            signers: [adminKey],
          },
        });

        assert.fail("Should throw an error");
      } catch (err: any) {
        assert.equal(
          err.code,
          ErrorStatusCodes.INTERNAL_ERROR,
          "Internal error",
        );
      }
    });

    it("(#3) Cannot update a node with an invalid gossip CA certificate format", async function () {
      const gossipCaCertificate = "invalid_certificate_format";

      try {
        await JSONRPCRequest(this, "updateNode", {
          nodeId: nodeId,
          gossipCaCertificate: gossipCaCertificate,
          commonTransactionParams: {
            signers: [adminKey],
          },
        });

        assert.fail("Should throw an error");
      } catch (err: any) {
        assert.equal(
          err.code,
          ErrorStatusCodes.INTERNAL_ERROR,
          "Internal error",
        );
      }
    });

    it("(#4) Fails with malformed hex string", async function () {
      const gossipCaCertificate = "not_hex_string";

      try {
        await JSONRPCRequest(this, "updateNode", {
          nodeId: nodeId,
          gossipCaCertificate: gossipCaCertificate,
          commonTransactionParams: {
            signers: [adminKey],
          },
        });

        assert.fail("Should throw an error");
      } catch (err: any) {
        assert.equal(
          err.code,
          ErrorStatusCodes.INTERNAL_ERROR,
          "Internal error",
        );
      }
    });
  });

  describe("GrpcCertificateHash", function () {
    it("(#1) Updates a node with a valid gRPC certificate hash", async function () {
      // Mock SHA-384 hash as hex string (48 bytes = 96 hex characters)
      const grpcCertificateHash = "a".repeat(96);

      const response = await JSONRPCRequest(this, "updateNode", {
        nodeId: nodeId,
        grpcCertificateHash: grpcCertificateHash,
        commonTransactionParams: {
          signers: [adminKey],
        },
      });

      expect(response.status).to.equal("SUCCESS");
    });

    it("(#2) Fails with empty gRPC certificate hash", async function () {
      const grpcCertificateHash = "";

      try {
        await JSONRPCRequest(this, "updateNode", {
          nodeId: nodeId,
          grpcCertificateHash: grpcCertificateHash,
          commonTransactionParams: {
            signers: [adminKey],
          },
        });

        assert.fail("Should throw an error");
      } catch (err: any) {
        assert.equal(
          err.data.status,
          "INVALID_GRPC_CERTIFICATE_HASH",
          "Invalid gRPC certificate hash",
        );
      }
    });

    it("(#3) Cannot update a node with an invalid gRPC certificate hash format", async function () {
      const grpcCertificateHash = "invalid_hash_format";

      try {
        await JSONRPCRequest(this, "updateNode", {
          nodeId: nodeId,
          grpcCertificateHash: grpcCertificateHash,
          commonTransactionParams: {
            signers: [adminKey],
          },
        });

        assert.fail("Should throw an error");
      } catch (err: any) {
        assert.equal(
          err.code,
          ErrorStatusCodes.INTERNAL_ERROR,
          "Internal error",
        );
      }
    });

    it("(#4) Fails with malformed hex string", async function () {
      const grpcCertificateHash = "not_hex_string";

      try {
        await JSONRPCRequest(this, "updateNode", {
          nodeId: nodeId,
          grpcCertificateHash: grpcCertificateHash,
          commonTransactionParams: {
            signers: [adminKey],
          },
        });

        assert.fail("Should throw an error");
      } catch (err: any) {
        assert.equal(
          err.code,
          ErrorStatusCodes.INTERNAL_ERROR,
          "Internal error",
        );
      }
    });
  });

  describe("GrpcWebProxyEndpoint", function () {
    it("(#1) Updates a node with a valid gRPC web proxy endpoint", async function () {
      const grpcWebProxyEndpoint = {
        ipAddressV4,
        port: 50211,
      };

      try {
        await JSONRPCRequest(this, "updateNode", {
          nodeId: nodeId,
          grpcWebProxyEndpoint: grpcWebProxyEndpoint,
          commonTransactionParams: {
            signers: [adminKey],
          },
        });

        assert.fail("Should throw an error");
      } catch (err: any) {
        assert.equal(
          err.data.status,
          "INVALID_SERVICE_ENDPOINT",
          "Invalid service endpoint",
        );
      }
    });

    it("(#2) Updates a node with a gRPC web proxy endpoint using domain name", async function () {
      const grpcWebProxyEndpoint = {
        domainName: "proxy.hedera.com",
        port: 443,
      };

      const response = await JSONRPCRequest(this, "updateNode", {
        nodeId: nodeId,
        grpcWebProxyEndpoint: grpcWebProxyEndpoint,
        commonTransactionParams: {
          signers: [adminKey],
        },
      });

      expect(response.status).to.equal("SUCCESS");
    });

    it("(#3) Deletes a gRPC web proxy endpoint", async function () {
      // Empty endpoint should delete the proxy endpoint
      const grpcWebProxyEndpoint = {};

      const response = await JSONRPCRequest(this, "updateNode", {
        nodeId: nodeId,
        grpcWebProxyEndpoint: grpcWebProxyEndpoint,
        commonTransactionParams: {
          signers: [adminKey],
        },
      });

      expect(response.status).to.equal("SUCCESS");
    });
  });

  describe("AdminKey", function () {
    beforeEach(async function () {
      const testNodeKey = await generateEd25519PrivateKey(this);
      const node = await createTestNode(testNodeKey, this);
      nodeId = node.nodeId;
      adminKey = node.adminKey;
      ipAddressV4 = node.ipAddressV4;
    });

    afterEach(async function () {
      nodeId = null as any;
    });

    it("(#1) Updates a node with a valid ED25519 public key as admin key", async function () {
      const newPrivateKey = await generateEd25519PrivateKey(this);
      const newPublicKey = await generateEd25519PublicKey(this, newPrivateKey);

      const response = await JSONRPCRequest(this, "updateNode", {
        nodeId: nodeId,
        adminKey: newPublicKey,
        commonTransactionParams: {
          signers: [adminKey, newPrivateKey],
        },
      });

      expect(response.status).to.equal("SUCCESS");
    });

    it("(#2) Updates a node with a valid ECDSAsecp256k1 public key as admin key", async function () {
      const newPrivateKey = await generateEcdsaSecp256k1PrivateKey(this);
      const newPublicKey = await generateEcdsaSecp256k1PublicKey(
        this,
        newPrivateKey,
      );

      const response = await JSONRPCRequest(this, "updateNode", {
        nodeId: nodeId,
        adminKey: newPublicKey,
        commonTransactionParams: {
          signers: [adminKey, newPrivateKey],
        },
      });

      expect(response.status).to.equal("SUCCESS");
    });

    it("(#3) Updates a node with a valid ED25519 private key as admin key", async function () {
      const newPrivateKey = await generateEd25519PrivateKey(this);

      const response = await JSONRPCRequest(this, "updateNode", {
        nodeId: nodeId,
        adminKey: newPrivateKey,
        commonTransactionParams: {
          signers: [adminKey, newPrivateKey],
        },
      });

      expect(response.status).to.equal("SUCCESS");
    });

    it("(#4) Updates a node with a valid ECDSAsecp256k1 private key as admin key", async function () {
      const newPrivateKey = await generateEcdsaSecp256k1PrivateKey(this);

      const response = await JSONRPCRequest(this, "updateNode", {
        nodeId: nodeId,
        adminKey: newPrivateKey,
        commonTransactionParams: {
          signers: [adminKey, newPrivateKey],
        },
      });

      expect(response.status).to.equal("SUCCESS");
    });

    it("(#5) Updates a node with a valid KeyList as admin key", async function () {
      const keyList = await generateKeyList(this, {
        type: "keyList",
        keys: [
          { type: "ed25519PublicKey" },
          { type: "ecdsaSecp256k1PublicKey" },
          { type: "ecdsaSecp256k1PrivateKey" },
        ],
      });

      const response = await JSONRPCRequest(this, "updateNode", {
        nodeId: nodeId,
        adminKey: keyList.key,
        commonTransactionParams: {
          signers: [adminKey, ...keyList.privateKeys],
        },
      });

      expect(response.status).to.equal("SUCCESS");
    });

    it("(#6) Updates a node with a valid nested KeyList as admin key", async function () {
      const nestedKeyList = await generateKeyList(
        this,
        twoLevelsNestedKeyListParams,
      );

      const response = await JSONRPCRequest(this, "updateNode", {
        nodeId: nodeId,
        adminKey: nestedKeyList.key,
        commonTransactionParams: {
          signers: [adminKey, ...nestedKeyList.privateKeys],
        },
      });

      expect(response.status).to.equal("SUCCESS");
    });

    it("(#7) Updates the admin key of a node to a new valid ThresholdKey of ED25519 and ECDSAsecp256k1 private and public keys", async function () {
      const thresholdKey = await generateKeyList(this, {
        type: "thresholdKey",
        threshold: 2,
        keys: [
          { type: "ed25519PublicKey" },
          { type: "ecdsaSecp256k1PublicKey" },
          { type: "ecdsaSecp256k1PrivateKey" },
        ],
      });

      const response = await JSONRPCRequest(this, "updateNode", {
        nodeId: nodeId,
        adminKey: thresholdKey.key,
        commonTransactionParams: {
          signers: [adminKey, ...thresholdKey.privateKeys],
        },
      });

      expect(response.status).to.equal("SUCCESS");
    });

    it("(#8) Fails with valid admin key without signing with the new key", async function () {
      const newAdminPrivateKey = await generateEd25519PrivateKey(this);
      const newAdminKey = await generateEd25519PublicKey(
        this,
        newAdminPrivateKey,
      );

      try {
        await JSONRPCRequest(this, "updateNode", {
          nodeId: nodeId,
          adminKey: newAdminKey,
          commonTransactionParams: {
            signers: [adminKey],
          },
        });
      } catch (err: any) {
        assert.equal(
          err.data.status,
          "INVALID_SIGNATURE",
          "Invalid signature error",
        );
        return;
      }

      assert.fail("Should throw an error");
    });

    it("(#9) Cannot update a node with an invalid admin key", async function () {
      try {
        await JSONRPCRequest(this, "updateNode", {
          nodeId: nodeId,
          adminKey: invalidKey,
          commonTransactionParams: {
            signers: [adminKey],
          },
        });

        assert.fail("Should throw an error");
      } catch (err: any) {
        assert.equal(
          err.code,
          ErrorStatusCodes.INTERNAL_ERROR,
          "Internal error",
        );
      }
    });
  });

  describe("DeclineReward", function () {
    beforeEach(async function () {
      const testNodeKey = await generateEd25519PrivateKey(this);
      const node = await createTestNode(testNodeKey, this);
      nodeId = node.nodeId;
      adminKey = node.adminKey;
      ipAddressV4 = node.ipAddressV4;
    });

    afterEach(async function () {
      nodeId = null as any;
    });

    it("(#1) Updates a node that accepts rewards (default)", async function () {
      const response = await JSONRPCRequest(this, "updateNode", {
        nodeId: nodeId,
        adminKey: adminKey,
        commonTransactionParams: {
          signers: [adminKey],
        },
      });

      expect(response.status).to.equal("SUCCESS");
    });

    it("(#2) Updates a node with declineReward set to true", async function () {
      const response = await JSONRPCRequest(this, "updateNode", {
        nodeId: nodeId,
        adminKey: adminKey,
        declineReward: true,
        commonTransactionParams: {
          signers: [adminKey],
        },
      });

      expect(response.status).to.equal("SUCCESS");
    });

    it("(#3) Updates a node with declineReward set to false", async function () {
      const response = await JSONRPCRequest(this, "updateNode", {
        nodeId: nodeId,
        adminKey: adminKey,
        declineReward: false,
        commonTransactionParams: {
          signers: [adminKey],
        },
      });

      expect(response.status).to.equal("SUCCESS");
    });
  });
});
