---
title: CLPR Service
nav_order: 9
has_children: true
---

# CLPR query compatibility

From the TCK repository root, install the locked dependencies with Node 22.22.3 or a supported newer LTS release. Supply the paths to the SDK checkouts you want to test.

```sh
npm ci
node scripts/run-clpr.mjs --js ../hiero-sdk-js --go ../hiero-sdk-go --java ../hiero-sdk-java
```

You can run one SDK at a time by supplying only its option. The command runs build tools from each supplied checkout, so use trusted sources. It prints each SDK commit and flags local changes. Keep the TCK commit with the results.

| SDK | Prerequisites | Tested revision |
| --- | --- | --- |
| JavaScript | Install the SDK workspace and build its proto and cryptography packages. Run `npm ci` in the SDK's `tck` directory. The runner uses Task, pnpm and Vitest. | [ac339236](https://github.com/hiero-ledger/hiero-sdk-js/commit/ac3392369007eae3a155e7fcf33d26422f428c3c) |
| Go | Install the Go toolchain specified by the SDK's `tck/go.mod`. | [eef063ca](https://github.com/hiero-ledger/hiero-sdk-go/commit/eef063ca0dd05e6e823f55b8f0f4e8c25505ee92) |
| Java | Use JDK 21 and the SDK's Gradle wrapper on a Unix-like system. | [d4713ccf](https://github.com/hiero-ledger/hiero-sdk-java/commit/d4713ccf9c58c5fea39234742c040d7195701903) |

The adapter suites read the same files from `test/fixtures/clpr`. Each SDK must report all 10 [proof queries](ProofQueries.md) and 13 [Mirror lookups](MirrorLookups.md) exactly once. Missing, skipped, duplicate, unexpected or failing shared cases produce a nonzero exit code. The JS filter excludes unrelated SDK tests. Build tools may download dependencies.

The responses are synthetic. These tests exercise request construction, payment handling, response decoding and error mapping through the adapters. Live proofs, signed lifecycle transactions and delivery between ledgers require a separate deployment.
