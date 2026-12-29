---
title: CLPR Proof Queries
parent: CLPR Service
nav_order: 1
---

# CLPR proof queries

## Description

The ledger configuration and endpoint manifest queries read the values and proofs a peer needs to establish or recover a CLPR connection. Both queries are available with either HAPI lifecycle. These cases are the first HAPI slice of [TCK #784](https://github.com/hiero-ledger/hiero-sdk-tck/issues/784).

## Design

Run the JSON-RPC methods through an SDK server using a fresh query for each case. Use a configured test operator and a controlled consensus endpoint. Capture the HAPI method, response type, recovery flag, and payment amount as applicable. A zero-cost answer must succeed without a nonzero payment. The positive-cost cases use synthetic responses and a local test operator.

For both queries, check the exact response values. Proof bytes pass through unchanged as lowercase hex. Empty proof bytes produce an empty string. Decimal strings preserve uint64 amounts above the JavaScript safe integer range.

[HAPI service and protobufs](https://github.com/hiero-ledger/hiero-consensus-node/tree/bbd86c90cf4a5bbd209ac89b6caac0b3f06789d0/hapi/hedera-protobuf-java-api/src/main/proto/services) · [SDK adapter methods](https://github.com/hiero-ledger/hiero-sdk-js/blob/8904ffdf31f34cef5e65f7a333fe9b65f1e2d1d8/tck/methods/clpr.ts#L244) · [SDK response types](https://github.com/hiero-ledger/hiero-sdk-js/blob/8904ffdf31f34cef5e65f7a333fe9b65f1e2d1d8/tck/response/clpr.ts#L7)

```js
await new ClprGetLedgerConfigurationQuery().execute(client);
await new ClprGetEndpointManifestQuery()
  .setForManifestRecovery(true)
  .execute(client);
```

## JSON-RPC API

The methods are `getClprLedgerConfiguration` and `getClprEndpointManifest`.

| Parameter | Type | Applies to | Meaning |
| --- | --- | --- | --- |
| `sessionId` | string | Both | Established TCK session. The driver supplies it. |
| `queryPayment` | optional decimal string | Both | Explicit payment in tinybars. |
| `maxQueryPayment` | optional decimal string | Both | Cap in tinybars for an automatically priced query. |
| `forManifestRecovery` | optional boolean | Endpoint manifest | Requests the recovery form. Defaults to false. |

| Method | Result fields |
| --- | --- |
| `getClprLedgerConfiguration` | `protocolVersion` as a number, `chainId` as a string, `timestamp` as seconds.nanoseconds, and `serviceAddress`, `initialTrustAnchor`, `initialTrustAnchorId`, and `configurationStateProof` as hex strings. In `throttles`, `maxGasPerMessage` and `maxSyncBytes` are decimal strings. The remaining limits are numbers. |
| `getClprEndpointManifest` | `version` as a decimal string, `serviceAddress` and `manifestStateProof` as hex strings, and `endpoints` as a list. Each endpoint has `serviceEndpoint.ipAddress` as a string, `serviceEndpoint.port` as a number, and `tlsCertificate` and `accountId` as hex strings. |

The SDK adapter maps a payment-cap rejection to JSON-RPC `-32603`. Check the error and the absence of an answer request so an unrelated failure cannot satisfy the case. [JS error mapping](https://github.com/hiero-ledger/hiero-sdk-js/blob/8904ffdf31f34cef5e65f7a333fe9b65f1e2d1d8/tck/server.ts#L60)

## Test cases

Implementation refers to the [synthetic adapter run](index.md).

| Case | Name | Input | Expected response | Implemented (Y/N) |
| --- | --- | --- | --- | --- |
| H01 | Free ledger configuration | Cost 0, proof `090a0b0c` | Exact configuration and proof, including both uint64 limits. No nonzero payment. | Y |
| H02 | Empty configuration proof | Cost 0, empty proof | Configuration with `configurationStateProof: ""`. | Y |
| H03 | Automatically paid configuration | Cost 10 | Cost request, then answer request with a signed payment covering the returned cost. Exact result. | Y |
| H04 | Explicitly paid configuration | `queryPayment: "7"` | Answer request with a signed payment of 7 tinybars. Exact result. | Y |
| H05 | Configuration payment cap | Cost 10, `maxQueryPayment: "5"` | Payment-cap error after the cost request. | Y |
| H06 | Free endpoint manifest | Cost 0, default recovery flag | Exact version, IPv4 and IPv6 endpoints, and proof. Recovery flag false or absent. No nonzero payment. | Y |
| H07 | Recovery with an empty manifest proof | Cost 0, recovery flag true, empty proof | Recovery flag true on the answer request. Result has `manifestStateProof: ""`. | Y |
| H08 | Automatically paid manifest | Cost 10 | Cost request, then answer request with a signed payment covering the returned cost. Exact result. | Y |
| H09 | Explicitly paid manifest | `queryPayment: "7"` | Answer request with a signed payment of 7 tinybars. Exact result. | Y |
| H10 | Manifest payment cap | Cost 10, `maxQueryPayment: "5"` | Payment-cap error after the cost request. | Y |

## Fixture

`test/fixtures/clpr/proof-queries.json` contains the numbered cases and shared answer bodies. For a cost step, return a successful `COST_ANSWER` header with the given tinybar cost. For an answer step, use the referenced `protobufResponse` under its `protobufField` and populate the named `proofField` with `proofHex`. Convert hex byte fields and decimal uint64 strings to protobuf values before encoding. The expected JSON-RPC result uses the referenced `jsonRpcResult` with its named proof field set to the expected hex. Compare the result and the recorded calls separately.

The proof and endpoint bytes in these vectors are synthetic. Live proof and payment validation uses a pinned CLPR-enabled consensus build.
