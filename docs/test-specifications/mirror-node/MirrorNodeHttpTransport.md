---
title: Mirror Node HTTP Transport
parent: Mirror Node
nav_order: 1
---

# Mirror Node HTTP Transport - Test specification

## Description:

This test specification covers the shared HTTP transport the SDKs use for mirror node REST calls, as defined in the [HTTP Transport Layer proposal](https://github.com/hiero-ledger/sdk-collaboration-hub/blob/main/proposals/http-transport-layer.md). The proposal's test plan names the tests the TCK can run: 2, 3, 8, 9, 17, 19, 20, 22, 23, 24, 25, 26, 28, 29, 31, 36, 37, 38, 38a, 44, 49, 51, 52 and 54. Each of them needs a mirror REST endpoint whose status codes, headers, redirects and timing the test controls, so this specification first defines that endpoint (the fixture) and the `setup` parameter that points an SDK at it.

Test numbers below are this specification's own. Each test names the proposal test it implements.

## Design:

### Routing

An SDK derives its mirror REST base URL from the client's mirror network. On a loopback mirror network the SDKs rewrite the port per endpoint family (`5551`, `8084`, `8545`), and for any other host they choose the scheme from the port. Neither lets a client reach a fixture on an ephemeral port, so the existing `mirrorNetworkIp` parameter cannot do it.

`setup` therefore takes an optional `mirrorNodeRestUrl` (see [Utility](../common/Utility.md#setup)). When it is set, the SDK server must send every mirror REST call the client makes to that base URL exactly as given. That applies to every endpoint family, with no port mapping and no scheme guessing. It must not change how the client reaches the consensus node or the mirror node's gRPC API.

An SDK server may honour the parameter with whatever its SDK's public API allows. The proposal names an injected transport as the extension point for test fakes. Whatever the mechanism, the retry policy, `Retry-After` handling, deadlines and pagination under test must be the SDK's own. A server that cannot route to the URL must fail `setup` rather than ignore the parameter. Every test also asserts that the fixture received at least one request, so a server that silently ignores the parameter fails loudly instead of testing a real mirror node.

### Fixture contract

The test driver runs the fixture in-process on an ephemeral `127.0.0.1` port and passes `http://127.0.0.1:<port>/api/v1` as `mirrorNodeRestUrl`. The SDK server must be able to reach that address, which is the same constraint the [ClientPing](../crypto-service/ClientPing.md) proxy places on `nodeIp`.

- **Scripted responses.** Before the call under test, the driver queues responses in order. Each response has a status code and optionally headers and a body. A string body is sent as-is, and any other body is sent as JSON. Each request takes the next queued response. Once the queue is empty, requests get a `404` with a mirror node error body. A `404` is never retried, so a test that queues too few responses records one extra request instead of starting a retry loop.
- **Request log.** The fixture records every request's method, target (path and query), headers, body and arrival time. The driver clears the log and the queue before each test and asserts only after the JSON-RPC response has returned.

Delays, redirects and oversized bodies will be added to the fixture together with the tests that need them.

**HTTP Transport Layer proposal (test plan):**

https://github.com/hiero-ledger/sdk-collaboration-hub/blob/main/proposals/http-transport-layer.md#test-plan

**Mirror node balances endpoint:**

https://docs.hedera.com/reference/rest-api/balances

## JSON-RPC API Endpoint Documentation

The tests call `getMirrorNodeAccountBalance` as defined in [MirrorNodeAccountBalanceQuery](../crypto-service/MirrorNodeAccountBalanceQuery.md#json-rpc-api-endpoint-documentation), because it makes exactly one mirror REST call (`GET /api/v1/balances?account.id={id}`) and nothing else. No new method is required.

## Property Tests

### **Retry:**

| Test no | Name                                                | Input                                                                                                                                                              | Expected response                                                                                                                                                                                                   | Implemented (Y/N) |
| ------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| 1       | Waits for Retry-After on a 429, then succeeds       | Fixture queue: `429` with `Retry-After: 2`, then `200` with a balance of `4200` for `0.0.1001`. Call `getMirrorNodeAccountBalance` with `accountId = "0.0.1001"`. | The call succeeds with `hbars = "4200"`. The fixture records exactly two `GET /api/v1/balances?account.id=0.0.1001` requests, and the second arrives about 2 s after the first (at least 1.9 s, under 3.5 s). Proposal test 25. | Y                 |

#### JSON Request Example

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "setup",
  "params": {
    "operatorAccountId": "0.0.1022",
    "operatorPrivateKey": "302e020100300506032b657004220420a608e2130a0a3cb34f86e757303c862bee353d9ab77ba4387ec084f881d420d4",
    "nodeIp": "127.0.0.1:50211",
    "nodeAccountId": "0.0.3",
    "mirrorNetworkIp": "127.0.0.1:5600",
    "mirrorNodeRestUrl": "http://127.0.0.1:43123/api/v1"
  }
}
```

#### JSON Response Example

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "result": {
    "message": "Successfully setup client.",
    "status": "SUCCESS"
  }
}
```
