# Hiero SDK TCK

[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/hiero-ledger/hiero-sdk-tck/badge)](https://scorecard.dev/viewer/?uri=github.com/hiero-ledger/hiero-sdk-tck)
[![CII Best Practices](https://www.bestpractices.dev/projects/10697/badge)](https://www.bestpractices.dev/en/projects/10697/passing)
[![License](https://img.shields.io/badge/license-apache2-blue.svg)](LICENSE)

A Technology Compatibility Kit (TCK) is a set of tools, documentation, and test suites used to verify whether a software implementation conforms to a specific technology standard or specification.
The TCK aims to verify compliant implementations of a Hiero SDK.
It will encompass tests that validate the implementation of consensus node software transactions and queries, performance and longevity testing.

Check out all our test specifications at [our website](https://hiero-ledger.github.io/hiero-sdk-tck/) for a better viewing experience!

## Setup

First you need to clone the repository

```
git clone git@github.com:hiero-ledger/hiero-sdk-tck.git
```

The TCK provides ready-to-use configurations to run tests against the [Hedera testnet](https://docs.hedera.com/networks) or [hiero-local-node](https://github.com/hiero-ledger/hiero-local-node).

### Configure usage of Hedera Testnet

- Get a Hedera testnet account ID and private key [here](https://portal.hedera.com/register)
- Rename `.env.testnet` to `.env`
- Add ECDSA account ID and private key to `.env`

### Configure usage of local node

- Start your [hiero-local-node](https://github.com/hiero-ledger/hiero-local-node)
- Rename `.env.custom_node` to `.env`

### Configure usage of a custom network

- Change the content of `.env` to fit to your network

### Start a JSON-RPC server

Start only the JSON-RPC server for the SDK you want to test. The JSON-RPC server for the specified SDK will parse the JSON formatted request received by the test driver. The JSON-RPC server will execute the corresponding function or procedure associated with that method and prepare the response in JSON format to send back to the test driver.

By default, the TCK will look for a JSON-RPC Server at: `http://localhost:8544/`, but this can be configured by changing the `JSON_RPC_SERVER_URL` in your `.env` file:

### Install and run

Install packages with npm

```
npm install
```

Run specific test file

```
npm run test:file src/tests/crypto-service/test-account-create-transaction.ts
```

Run all tests

```
npm run test
```

### Node-service tests and network pollution

The node-service suites submit real `NodeCreate` transactions, which add
entries to the network's address book. The suites delete every node they
create when they finish (even after failed assertions), but a run that is
killed mid-suite leaves phantom nodes behind — on persistent shared
environments these have hit the `nodes.maxNumber` cap and broken
consensus-node upgrades.

Three controls exist (see issue #667):

- **Exclude the node-service suites entirely** — the safe default for shared
  environments:

  ```
  npm run test:no-node-service
  ```

- **Sweep leftovers from previous crashed runs** before the suite starts.
  Off by default; requires both variables, and refuses to run otherwise:

  ```
  TCK_NODE_SWEEP=true TCK_PROTECTED_NODE_IDS=0,1,2,3 npm run test
  ```

  `TCK_PROTECTED_NODE_IDS` lists the node IDs of the environment's *real*
  consensus nodes; every other node is deleted. The sweep walks the node id
  space on the consensus network itself (node IDs are sequential), because
  the mirror's `/network/nodes` roster reflects the address book *file*,
  which regenerates only on upgrades — freshly leaked phantom nodes are
  invisible there. The sweep (and node cleanup in general, once a leftover
  node's admin key is lost) requires a **privileged operator** such as the
  treasury account, since only privileged accounts can delete nodes without
  their admin keys. Never enable the sweep on a network where non-TCK actors
  legitimately create nodes.

  > **Note:** deleting nodes does *not* free `nodes.maxNumber` capacity — the
  > consensus cap counts tombstoned (deleted) nodes until they are purged, so
  > each full node-service run permanently burns ~46 of the (default 100)
  > node-id budget between purges. Cleanup prevents roster/upgrade pollution;
  > it cannot prevent cap exhaustion on a network that never purges. Plan
  > shared-environment capacity accordingly.

- **Post-run verification** runs automatically whenever a Mirror Node REST
  URL is configured: the run's successful `NODECREATE` transactions are
  counted against its successful `NODEDELETE` transactions via the mirror's
  transaction stream (prompt, unlike the address-book roster). Results are
  reported in the console and in `mochawesome-report/run-info.json` under
  `nodes` (`baselineCount`, `createdCount`, `deletedCount`,
  `mirrorCreatedCount`, `mirrorDeletedCount`, `leakedCount`,
  `leakedNodeIds`), so CI can gate on `leakedCount == 0`.

### Reports

After running `npm run test` the generated HTML and JSON reports can be found in the `mochawesome-report` folder

### Linting and Formatting

To ensure code quality and consistent styling, you can run ESLint and Prettier on the codebase.

To check for **code issues**, run:

```
npm run lint
```

To **format** the code run:

```
npm run format
```

### OpenAPI Model Generation

The TCK uses OpenAPI model generation to create TypeScript interfaces and types from the `Hiero Mirror Node API` specification. This allows for type-safe interaction with the Mirror Node API and provides better development experience with autocompletion and type checking.

The OpenAPI specification is defined in `mirror-node.yaml` and contains the complete API schema, including:

- API endpoints and their paths
- Request/response structures
- Data types and models
- Query parameters
- Authentication methods

#### Generation Process

1. Generate the TypeScript models:

```bash
npm run generate-mirror-node-models
```

2. Clean up and reorganize the generated files:

```bash
task cleanup-generated-mirror-node-models
```

The cleanup task (defined in `Taskfile.yaml`) performs the following:

- Removes unnecessary `core` and `services` directories
- Flattens the directory structure by moving files from `models/` to the root
- Updates import paths in `index.ts` to reflect the new structure

**You can also run both steps together using (recommended):**

```bash
task generate-mirror-node-models
```

This command uses `openapi-typescript-codegen` to parse the `mirror-node.yaml` file and generate corresponding TypeScript models in `src/utils/models/mirror-node-models`

## Docker

The TCK is also available as a Docker image, providing an easy way to run tests in an isolated environment.

### Pull the Docker Image

You can pull the pre-built Docker image from DockerHub:

```bash
docker pull ivaylogarnev/hiero-tck-client
```

### Running Tests

The Docker image supports running tests against both local and testnet environments.

#### Local Network (Default)

To run tests against a local network:

```bash
# Run specific test
docker run --network host -e TEST=AccountCreate -e  JSON_RPC_SERVER_URL=http://host.docker.internal:${YOUR_SERVER_PORT}  ivaylogarnev/hiero-tck-client

# Run all tests
docker run --network host -e JSON_RPC_SERVER_URL=http://host.docker.internal:${YOUR_SERVER_PORT} ivaylogarnev/tck-client
```

_NOTE: The default port is 8544._

### Configuring any custom local network

To run tests against any other custom local network, you need to set the following environment variables:

| Environment Variable           | Description                             |
| ------------------------------ | --------------------------------------- |
| `OPERATOR_ACCOUNT_ID`          | The account ID of the operator          |
| `OPERATOR_ACCOUNT_PRIVATE_KEY` | The private key of the operator account |
| `JSON_RPC_SERVER_URL`          | The URL of the JSON-RPC server          |

For a complete list of configurable environment variables, refer to the `.env.custom_node` file. This file contains default values and descriptions for each variable, which can be adjusted to fit your custom network setup.

#### Testnet

To run tests against Hedera Testnet:

```bash
docker run --network host \
  -e NETWORK=testnet \
  -e OPERATOR_ACCOUNT_ID=your-account-id \
  -e OPERATOR_ACCOUNT_PRIVATE_KEY=your-private-key \
  -e  JSON_RPC_SERVER_URL=http://host.docker.internal:${YOUR_SERVER_PORT}
  # Run specific test
  -e TEST=AccountCreate \
  ivaylogarnev/hiero-tck-client
```

### Available Tests

The available test options include:

- AccountAllowanceApprove
- AccountAllowanceDelete
- AccountCreate
- AccountDelete
- AccountUpdate
- FileAppend
- FileCreate
- FileUpdate
- TokenAirdropCancel
- TokenAirdropClaim
- TokenAirdrop
- TokenAssociate
- TokenBurn
- TokenCreate
- TokenDelete
- TokenDissociate
- TokenFeeScheduleUpdate
- TokenFreeze
- TokenGrantKyc
- TokenMint
- TokenPause
- TokenReject
- TokenRevokeKyc
- TokenUnfreeze
- TokenUnpause
- TokenUpdate
- TokenWipe
- TransferCrypto
- TopicCreate
- TopicDelete
- TopicMessageSubmit
- TopicUpdate
- ContractCreate
- ContractUpdate
- ContractDelete
- ContractExecute
- ScheduleCreate
- ScheduleSign
- NodeCreate
- NodeUpdate
- NodeDelete
- ALL (runs all tests)

Running an invalid test name will display the complete list of available tests.

### Building the Docker Image Locally

If you want to build the image locally:

```bash
docker build -t hiero-tck-client .
```

Then run it using the [same commands](#local-network-default) as above, replacing `ivaylogarnev/hiero-tck-client` with `hiero-tck-client`.

### Docker Additional Notes

`RunTestsInContainer.ts` is the entry point for the Docker image. It sets the network environment, maps the ports, and runs the tests. This file is specifically used for running tests within the Docker environment and does not affect how tests are run locally. For local test execution, please refer to the instructions provided in the [Install and run](#install-and-run) section above.

## Run the TCK with npx

The TCK CLI package is
[`@hiero-ledger/sdk-tck`](https://www.npmjs.com/package/@hiero-ledger/sdk-tck).
The package runs the suite without a clone of this repository. Its version is
the suite version, so pin it to run a known set of tests:

```sh
npx @hiero-ledger/sdk-tck@<version> --server http://localhost:8544 --test AccountCreate
```

> The first npm release is still pending. Until then, run the same CLI from a
> clone with `npm run tck -- <options>`.

Or add it to a project, where Renovate or Dependabot can keep it up to date:

```sh
npm install --save-dev @hiero-ledger/sdk-tck
npx hiero-sdk-tck --test ALL
```

Use Node.js 22.22.2 or later, 24.15 or later, or 26 and later (the range of `jsdom`, which the suite depends on). Node.js 20 is not supported.

### Options

| Option                | Description                                                                          |
| --------------------- | ------------------------------------------------------------------------------------ |
| `--server <url>`      | JSON-RPC server URL (default `http://localhost:8544/`)                              |
| `--network <name>`    | Network profile with default endpoints and operator: `local` (default) or `testnet` |
| `--config <path>`     | Dotenv file with the configuration (default `./.env`, optional)                      |
| `--test <name>`       | Test to run, repeatable or comma-separated (default `ALL`); see `--list`            |
| `--grep <pattern>`    | Only run tests whose title matches the pattern                                      |
| `--report-dir <path>` | Report directory (default `./mochawesome-report`)                                   |
| `--jobs <n>`          | Parallel workers when running more than one test file (default `7`)                 |
| `--list`              | Print the available test names                                                      |
| `--version`, `--help` | Print the TCK version or the usage                                                  |

### Configuration

The CLI reads the same variables as a run from a clone (see `.env.custom_node`
for the full list). Precedence: CLI options > environment variables > config
file (`--config`, default `./.env`) > defaults of the `--network` profile.

- `local` takes its defaults from `.env.custom_node`, shipped in the package:
  a hiero-local-node or Solo network, including its development operator
  account.
- `testnet` takes its defaults from `.env.testnet` and needs
  `OPERATOR_ACCOUNT_ID` and `OPERATOR_ACCOUNT_PRIVATE_KEY` from the
  environment or the config file.
- A variable set to an empty value turns off the profile default, for example
  `NODE_IP=` to skip the consensus node check.

### Report and exit code

The mochawesome HTML and JSON reports and `run-info.json` are written to
`./mochawesome-report` in the working directory, or to `--report-dir`. The
exit code follows `scripts/check-test-results.mjs`, the same verdict as the
GitHub Action:

| Exit code | Meaning                                                      |
| --------- | ------------------------------------------------------------ |
| `0`       | All selected tests passed                                    |
| `1`       | A test or hook failed, or registered tests never ran         |
| `2`       | The run crashed or preflight aborted before writing a report |
| `3`       | Invalid options or configuration                             |

## Run the TCK from an SDK repository's CI

This repository is also a composite GitHub Action. An SDK workflow builds its
JSON-RPC server, starts it and a network, and then runs the whole suite with
one step:

```yaml
jobs:
  tck:
    name: TCK Compatibility
    runs-on: ubuntu-latest
    # Run the suite only once the repository's required checks have passed.
    needs: [build, test]
    steps:
      - uses: actions/checkout@<sha> # v4
      - name: Build and start the JSON-RPC server
        run: |
          npm ci && npm run build
          (cd tck && npm install && nohup npm run start &)
      - name: Prepare Hiero Solo
        uses: hiero-ledger/hiero-solo-action@<sha> # v0.22.0
        with:
          installMirrorNode: true
          haproxyPort: 50211
          mirrorNodePortRest: 5551
      - name: Run the TCK
        uses: hiero-ledger/hiero-sdk-tck@c9e7169888d86be4793cde5932ce57d9450a9761 # v0.14.0
```

Pin the action to the full commit SHA of a release tag and name the tag in the
comment. The tag versions the suite and the action together, so a pin says
which tests ran. Bump it on purpose; a new test for a feature the SDK does not
have yet would otherwise turn the check red. `v0.14.0` is the first release
that includes the action.

By default, the workflow builds and starts the SDK server and network. Optional
`server-command` and `start-solo` inputs let the action manage their lifecycle;
leaving them unset preserves the existing behavior. The SDK build remains in
the calling workflow. The action installs the suite, waits for the server to accept connections, runs the
suite, writes the counts to the job summary, uploads the mochawesome report as
an artifact and fails the job last. Results are collected also when an earlier
step failed, so the job summary always says what happened, and a failed upload
is a warning that does not change the outcome. The
outcome is read from the report, not from mocha's exit code: a failed test, a
failed hook or a registered test that never ran fails the job. Tests the run's
options leave out, such as `--grep` in `test-matrix`, are counted apart and do
not fail it.

The action sets up Node.js `node-version` with `actions/setup-node`, and a
composite action cannot undo that: the steps that follow it in the same job run
on that Node.js version too. Put the action last in the job, or set up the
version those steps need after it.

### Inputs

| Input                       | Default                                      | Description                                                                               |
| --------------------------- | -------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `server-command`           | empty                                        | Optional foreground Bash command to start the server; empty uses the caller's server       |
| `server-working-directory` | `.`                                          | Directory inside the workflow workspace for the server command                            |
| `start-solo`               | `false`                                      | Provision and clean up an isolated Solo network at the default TCK endpoints               |
| `solo-version`             | `0.91.0`                                     | Solo CLI version for managed startup                                                      |
| `consensus-node-version`   | empty                                        | Managed consensus version; empty uses the selected Solo release's default                  |
| `mirror-node-version`      | `v0.138.0`                                   | Mirror node version for managed startup                                                   |
| `json-rpc-server-url`       | `http://127.0.0.1:8544`                      | The SDK's JSON-RPC server, started by the workflow                                        |
| `server-timeout`            | `120`                                        | Seconds to wait for the server to accept connections                                      |
| `node-ip`                   | `127.0.0.1:50211`                            | Consensus node gRPC address                                                               |
| `node-account-id`           | `0.0.3`                                      | Consensus node account                                                                    |
| `operator-account-id`       | `0.0.2`                                      | Operator account                                                                          |
| `operator-private-key`      | the Solo genesis key                         | Operator private key, pass a secret for any other network                                 |
| `mirror-network`            | `127.0.0.1:5600`                             | Mirror node gRPC address                                                                  |
| `mirror-node-rest-url`      | `http://127.0.0.1:5551`                      | Mirror node REST API                                                                      |
| `mirror-node-rest-java-url` | `http://127.0.0.1:8084`                      | Mirror node REST Java API                                                                 |
| `node-timeout`              | `30000`                                      | Consensus node request timeout in milliseconds                                            |
| `test-matrix`               | empty                                        | Files or globs to run instead of the whole suite, one per line (see Run a subset)         |
| `test-script`               | `test`                                       | npm script for a whole-suite run                                                          |
| `node-version`              | `22`                                         | Node.js version that runs the suite                                                       |
| `artifact-name`             | `tck-report`                                 | Name of the report artifact, unique within a workflow run                                 |
| `upload-report`             | `true`                                       | Upload the report                                                                         |

The network defaults are the Solo values the compatibility workflows in this
repository use (`haproxyPort: 50211`, `mirrorNodePortRest: 5551`); pass the
inputs that differ for another network.

### Optional server and Solo startup

These inputs require a commit containing the orchestration change; they are not
available in v0.14.0. After the SDK workflow has built its checkout, a JavaScript
example is:

```yaml
- name: Run the TCK
  uses: hiero-ledger/hiero-sdk-tck@<commit-containing-this-change>
  with:
    start-solo: "true"
    solo-version: "0.91.0"
    mirror-node-version: "v0.138.0"
    server-working-directory: tck
    server-command: |
      npm install --no-save .. ../node_modules/long
      exec ./node_modules/.bin/ts-node server.ts
```

`server-command` is a trusted workflow shell command, run with Bash and inherited
workflow environment. It must exit when the server exits. Keep the server in the
foreground and its children in the same process group so the action can stop
them. Leave the input empty to start the server in the calling workflow. The command's working directory must be inside the workflow workspace.
The action saves the server log as `<artifact-name>-server-log` and terminates its
managed process group on success, failure or cancellation.

`start-solo` delegates deployment to the pinned `hiero-solo-action`. It requires an
isolated, ephemeral Linux runner with Docker, uses the default TCK endpoints and
refuses an existing `solo-e2e` cluster. Custom network endpoints remain supported
with `start-solo: "false"`. The pinned Solo installer clears `~/.solo` at startup,
even when no `solo-e2e` cluster exists. Cleanup targets the cluster reserved by
this call, including after a partial deployment failure. The action's temporary
Node.js version also applies to the server command.

The TCK maintainers own shared lifecycle and result handling. Each SDK's
maintainers own its build/start commands and Dockerfiles in that SDK's repository.
This action has no SDK preset inventory and does not build the SDK. The existing
wait/run/collect/verdict implementation is used in both modes.

### Outputs

`outcome` (`success` or `failure`) and `reason`, the counts `total`, `passed`,
`failed`, `pending`, `hook-failures`, `skipped` (registered tests that never
ran, usually behind a failed hook), `not-selected` (registered tests the run's
options left out, such as `--grep`) and `registered`, `duration-ms`,
`tck-version` and `sdk-server-version`
(from the run info the preflight writes), `leaked-nodes`, `report-path` and
the test command's `exit-code`.

### Run a subset

```yaml
- uses: hiero-ledger/hiero-sdk-tck@c9e7169888d86be4793cde5932ce57d9450a9761 # v0.14.0
  with:
    test-matrix: |
      src/tests/token-service/*.ts
      src/tests/crypto-service/test-account-create-transaction.ts
```

Every line goes into one mocha call, so a mocha option applies to the whole
run, not only to the file on its line. This runs the tests of one file whose
names match the pattern:

```yaml
- uses: hiero-ledger/hiero-sdk-tck@c9e7169888d86be4793cde5932ce57d9450a9761 # v0.14.0
  with:
    test-matrix: |
      src/tests/crypto-service/test-account-create-transaction.ts
      --grep 'Creates an account'
```

The tests the pattern leaves out are reported as `not-selected` and do not fail
the job.

The compatibility workflows in `.github/workflows` use the action from the
checkout (`uses: ./tck`), so every pull request here exercises it. The helper
scripts live in `scripts/action/`; `npm run test:action` runs their tests.

## TCK Release Process

To release a new version of the TCK, follow these steps:

1. **Rename the previous 'latest' Docker image with last tag in the repository**:

   ```sh
   # This pulls the current 'latest' image, tags it with the specified
   # version number, and pushes it to DockerHub

   task tag-previous-version VERSION=v*.*.*
   ```

2. **Update Test Suites:**

   - Add new tests to `test_regression.yml`
   - Register test paths in `src/utils/constants/test-paths.ts`
   - Bump `version` in `package.json` (and `package-lock.json`) to the new
     version, for example with `npm version <version> --no-git-tag-version`
   - In `CHANGELOG.md`, move the entries under `## [Unreleased]` to a new
     `## [<version>] - <YYYY-MM-DD>` section and add its compare link at the
     bottom of the file
   - Submit a pull request and merge the changes

   > **Before the first npm release (one-time setup):** npm can only add a
   > trusted publisher to a package that already exists on the registry, so a
   > maintainer of the `@hiero-ledger` npm organization creates the package
   > first and then connects it to the publish workflow:
   >
   > 1. **Create the package with a placeholder version.** Signed in to npm
   >    with 2FA, publish a placeholder by hand from an empty directory. Use
   >    a prerelease version, not the release version: npm never accepts the
   >    same version twice, and the first real release must come from the
   >    workflow so that it carries provenance.
   >
   >    ```sh
   >    mkdir sdk-tck-placeholder && cd sdk-tck-placeholder
   >    cat > package.json <<'JSON'
   >    {
   >      "name": "@hiero-ledger/sdk-tck",
   >      "version": "0.0.0-placeholder.0",
   >      "description": "Placeholder. Releases are published by npm-publish.yml in hiero-ledger/hiero-sdk-tck.",
   >      "license": "Apache-2.0",
   >      "repository": {
   >        "type": "git",
   >        "url": "git+https://github.com/hiero-ledger/hiero-sdk-tck.git"
   >      }
   >    }
   >    JSON
   >    npm publish --access public --tag placeholder
   >    ```
   >
   > 2. **Add the trusted publisher.** On npmjs.com, open the package's
   >    **Settings**, add a trusted publisher for GitHub Actions with
   >    repository `hiero-ledger/hiero-sdk-tck` and workflow file
   >    `npm-publish.yml`, and under **Allowed actions** allow `npm publish`.
   >    Without it, the tag in step 3 cannot publish the package.
   > 3. **After the first release,** deprecate the placeholder so nobody
   >    installs it:
   >    `npm deprecate @hiero-ledger/sdk-tck@0.0.0-placeholder.0 "Placeholder, use a released version"`.

3. **Tag current version:**

   ```sh
   git tag -a v*.*.* -m "Stable tag v*.*.*"
   git push origin v*.*.*
   ```

4. **Build and Push New Docker Image:**
   ```sh
   # Builds the Docker image and pushes it with the 'latest' tag
   task release-hiero-tck-client
   ```

> **Docker Image Versioning:** The `latest` tag always points to the most recent version. Previous versions are preserved by tagging them with their specific version numbers in **step 1**.

**Note:** Ensure all tests pass before creating a new release.

**Note:** The tag also versions the GitHub Action (`uses: hiero-ledger/hiero-sdk-tck@<sha>`). After tagging, update the pinned commit in the example under "Run the TCK from an SDK repository's CI".

**Note:** Pushing the tag also publishes the npm package `@hiero-ledger/sdk-tck` through `.github/workflows/npm-publish.yml`, with npm provenance, as the JS SDK does:

- The tag must match the `version` in `package.json`, or the workflow fails without publishing.
- A stable tag (`v0.15.0`) publishes to the `latest` dist-tag and a beta tag (`v0.15.0-beta.1`) to `beta`, so `npx @hiero-ledger/sdk-tck` keeps running the latest stable version. Other prerelease tags are rejected.
- To publish an existing tag again, for example after a failed run, run the workflow manually from the Actions tab and choose the tag under **Use workflow from**. A manual run from a branch is rejected, so the published package and its provenance always come from the tagged commit. With **Dry run** checked it packs and checks the package without publishing. A version that is already on npm is skipped.

## Contributing

Whether you're fixing bugs, enhancing features, or improving documentation, your contributions are important — let's build something great together!

Please read our [contributing guide](https://github.com/hiero-ledger/.github/blob/main/CONTRIBUTING.md) to see how you can get involved.

If your change affects SDK teams that run the TCK (a new or changed test, the CLI, the GitHub Action, the report or a runtime requirement), add an entry under `## [Unreleased]` in [`CHANGELOG.md`](CHANGELOG.md). CI, documentation and dev-only changes don't need one.

## About Users and Maintainers

Users and Maintainers guidelines are located in **[Hiero-Ledger's CONTRIBUTING.md file](https://github.com/hiero-ledger/.github/blob/main/CONTRIBUTING.md#about-users-and-maintainers)** under the "About-Users-and-Maintainers" section.

## Code of Conduct

Hiero uses the Linux Foundation Decentralised Trust [Code of Conduct](https://www.lfdecentralizedtrust.org/code-of-conduct).

## License

[Apache License 2.0](LICENSE)
