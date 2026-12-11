---
title: CLPR Mirror Node Lookups
parent: CLPR Service
nav_order: 2
---

# CLPR Mirror Node lookups

## Description

The Channel lookup reads a completed Channel by ID. The Connector lookup reads an active Connector on that Channel. These are the Mirror REST cases for [TCK #784](https://github.com/hiero-ledger/hiero-sdk-tck/issues/784).

## Design

Use a separate Mirror test group. Configure the SDK to call a controlled REST endpoint and capture each request target. Both methods work without a payer. Check the returned IDs, preserve large counters and tinybar amounts as decimal strings, and preserve nanosecond timestamps and nullable fields. Use deterministic HTTP responses for the cases below. Live verification uses existing rows on a deployment serving both routes and allows for ingestion lag.

| Lookup | HTTP request |
| --- | --- |
| Channel | `GET /api/v1/clpr/channels?channel.id=0x{channelId}` |
| Connector | `GET /api/v1/clpr/channels/0x{channelId}/connectors?connector.id=0x{connectorId}` |

The Mirror API accepts bare hex IDs with an optional `0x` prefix. A Connector row with `deleted: true` is excluded from an active lookup. [Mirror REST contract](https://github.com/hiero-ledger/hiero-mirror-node/blob/8d221795fcf075cb8a6e140dbd81419eef9a787f/rest/api/v1/openapi.yml#L473) · [SDK adapter methods](https://github.com/hiero-ledger/hiero-sdk-js/blob/8904ffdf31f34cef5e65f7a333fe9b65f1e2d1d8/tck/methods/clpr.ts#L298)

```js
await new MirrorNodeClprChannelQuery({ channelId }).execute(client);
await new MirrorNodeClprConnectorQuery({ channelId, connectorId }).execute(
  client,
);
```

## JSON-RPC API

| Method | Parameters |
| --- | --- |
| `getMirrorNodeClprChannel` | `sessionId`, `channelId` |
| `getMirrorNodeClprConnector` | `sessionId`, `channelId`, `connectorId` |

The driver supplies `sessionId`. Each ID is required and is a lowercase 32-byte hex string without a prefix. HTTP targets add `0x`.

| Method | Result fields |
| --- | --- |
| `getMirrorNodeClprChannel` | `channelId`, `chainId`, `status`, nullable `verifierContractId`, `verifierFingerprint`, and `trustAnchorId`, decimal strings `nextMessageId`, `ackedMessageId`, and `receivedMessageId`, and `createdTimestamp` and `modifiedTimestamp` as seconds.nanoseconds. |
| `getMirrorNodeClprConnector` | `channelId`, `connectorId`, nullable `connectorContractId`, `adminKey` as `{ _type: "ProtobufEncoded", key: "<hex>" }`, decimal strings `lockedStake`, `inFlightMessageCount`, and `slashCount`, and `createdTimestamp` as seconds.nanoseconds. |

An empty collection from HTTP 200 returns JSON-RPC `-32001` with the corresponding CLPR status in `error.data.status`. A Connector row with `deleted: true` also returns `CLPR_CONNECTOR_NOT_FOUND`. A route-level HTTP 404 returns JSON-RPC `-32603` without a CLPR not-found status. Invalid or missing IDs also return `-32603` in the reference adapter and send no HTTP request. [Response types](https://github.com/hiero-ledger/hiero-sdk-js/blob/8904ffdf31f34cef5e65f7a333fe9b65f1e2d1d8/tck/response/clpr.ts#L38) · [JSON-RPC error mapping](https://github.com/hiero-ledger/hiero-sdk-js/blob/8904ffdf31f34cef5e65f7a333fe9b65f1e2d1d8/tck/server.ts#L60)

## Test cases

| Case | Name | Input or scripted reply | Expected response | Implemented (Y/N) |
| --- | --- | --- | --- | --- |
| M01 | Known Channel | One matching Channel | Exact result, including large counters and the timestamp range's start. | N |
| M02 | Active Connector | One matching Connector with `deleted: false` | Exact result, including stake and complete admin key bytes. | N |
| M03 | Nullable Channel fields | Matching Channel with null verifier and trust anchor fields | Nulls preserved in the result. | N |
| M04 | Nullable Connector contract | Matching active Connector with null contract ID | Null contract ID preserved in the result. | N |
| M05 | Missing Channel ID | Omit `channelId` in Channel query | JSON-RPC error with no HTTP request. | N |
| M06 | Malformed Channel ID | Use `channelId: "11"` in Channel query | JSON-RPC error with no HTTP request. | N |
| M07 | Missing Connector ID | Supply only `channelId` in Connector query | JSON-RPC error with no HTTP request. | N |
| M08 | Malformed Connector ID | Supply `connectorId: "zz"` in Connector query | JSON-RPC error with no HTTP request. | N |
| M09 | Channel absent | HTTP 200 with empty `channels` | Error status `CLPR_CHANNEL_NOT_FOUND`. | N |
| M10 | Active Connector absent | HTTP 200 with empty `connectors` | Error status `CLPR_CONNECTOR_NOT_FOUND`. | N |
| M11 | Channel route unavailable | HTTP 404 | HTTP failure mapped to `-32603`. | N |
| M12 | Connector route unavailable | HTTP 404 | HTTP failure mapped to `-32603`. | N |
| M13 | Deleted Connector | One matching Connector with `deleted: true` | Error status `CLPR_CONNECTOR_NOT_FOUND`. | N |

## Fixture

`test/fixtures/clpr/mirror-lookups.json` contains synthetic REST response bodies and expected SDK adapter results. Compare `http.target` with the actual request path and query, and return the scripted status and body. A mock may answer a single legacy request using `eq:` ID filters and, for Connector queries, `status=eq:ACTIVE` with HTTP 400 before requiring the exact `http.target` on the next request. A null `http` means the case must make zero HTTP requests. Match the specified error code and status fields without comparing diagnostic text.
