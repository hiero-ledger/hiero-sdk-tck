// SPDX-License-Identifier: Apache-2.0
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { JSDOM } from "jsdom";

const fixtures = fileURLToPath(
  new URL("../test/fixtures/clpr/", import.meta.url),
);
const read = (file) => readFileSync(file, "utf8");

function cases(file) {
  // Read only case IDs. The adapters read the original, lossless wire values.
  const fixture = JSON.parse(read(join(fixtures, file)));
  if (fixture.formatVersion !== 1 || !fixture.cases?.length) {
    throw new Error("Unsupported or empty CLPR fixture " + file);
  }
  return fixture.cases.map(({ id }) => id);
}

export const expected = [
  ...cases("proof-queries.json"),
  ...cases("mirror-lookups.json"),
];

export function verify(results) {
  const missing = new Set(expected);
  if (missing.size !== expected.length) {
    throw new Error("Duplicate CLPR fixture IDs");
  }
  for (const [id, passed] of results) {
    if (!missing.delete(id)) {
      throw new Error("Unexpected or duplicate CLPR case " + id);
    }
    if (!passed) {
      throw new Error("CLPR case failed or skipped " + id);
    }
  }
  if (missing.size) {
    throw new Error("Missing CLPR cases " + [...missing].join(", "));
  }
}

export function jsResults(report) {
  return JSON.parse(report).testResults.flatMap(({ assertionResults }) =>
    assertionResults
      .filter(({ title }) => title.startsWith("shared fixture "))
      .map(({ title, status }) => [
        title.slice("shared fixture ".length),
        status === "passed",
      ]),
  );
}

export function goResults(report) {
  const results = [];
  for (const line of report.trim().split("\n")) {
    const { Test: name, Action: action } = JSON.parse(line);
    const match = /^TestClprShared(?:Mirror|Proof)Fixtures\/(.+)$/.exec(name);
    if (match && ["pass", "fail", "skip"].includes(action)) {
      results.push([match[1], action === "pass"]);
    }
  }
  return results;
}

export function javaResults(report) {
  const dom = new JSDOM(report, { contentType: "text/xml" });
  try {
    return Array.from(
      dom.window.document.querySelectorAll("testcase"),
      (item) => [
        item.getAttribute("name"),
        !item.querySelector("failure, error, skipped"),
      ],
    );
  } finally {
    dom.window.close();
  }
}

function run(sdk, cwd) {
  const exec = (command, args, capture = true) =>
    execFileSync(command, args, {
      cwd,
      env: { ...process.env, CLPR_TCK_FIXTURES: fixtures },
      stdio: ["ignore", capture ? "pipe" : "inherit", "inherit"],
      encoding: "utf8",
      maxBuffer: 8 * 1024 * 1024,
    });
  const sha = exec("git", ["rev-parse", "HEAD"]).trim();
  const dirty = exec("git", ["status", "--porcelain"]).trim();
  process.stdout.write(
    sdk + " " + sha + (dirty ? " (working tree changes)" : "") + "\n",
  );
  if (sdk === "go") {
    return goResults(
      exec("go", [
        "-C",
        "tck",
        "test",
        "-count=1",
        "-json",
        "-run",
        "^TestClprShared",
        "./cmd",
      ]),
    );
  }
  if (sdk === "js") {
    exec("task", ["build:compile"], false);
    const temp = mkdtempSync(join(tmpdir(), "clpr-"));
    try {
      const file = join(temp, "vitest.json");
      exec(
        "pnpm",
        [
          "exec",
          "vitest",
          "run",
          "--config=test/vitest-tck.config.ts",
          "-t",
          "shared fixture ",
          "--reporter=default",
          "--reporter=json",
          "--outputFile.json=" + file,
        ],
        false,
      );
      return jsResults(read(file));
    } finally {
      rmSync(temp, { recursive: true, force: true });
    }
  }
  const suite = "com.hedera.hashgraph.tck.methods.sdk.ClprSharedFixturesTest";
  const report = join(
    cwd,
    "tck/build/test-results/test",
    "TEST-" + suite + ".xml",
  );
  const start = Date.now();
  exec(
    "./gradlew",
    [
      "--no-scan",
      "-PclprFixtureDir=" + fixtures,
      ":tck:test",
      "--tests",
      suite,
      "--rerun",
    ],
    false,
  );
  if (statSync(report).mtimeMs < start) {
    throw new Error("Gradle did not produce a fresh CLPR report");
  }
  return javaResults(read(report));
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const { values } = parseArgs({
    options: {
      js: { type: "string" },
      go: { type: "string" },
      java: { type: "string" },
    },
  });
  if (!Object.keys(values).length) {
    throw new Error("Supply SDK checkout paths with --go, --js or --java");
  }
  for (const [sdk, dir] of Object.entries(values)) {
    try {
      verify(run(sdk, dir));
      process.stdout.write(
        sdk + " passed " + expected.length + " synthetic CLPR cases\n",
      );
    } catch (error) {
      if (error.stdout) {
        process.stderr.write(error.stdout);
      }
      process.stderr.write(sdk + " " + error.message + "\n");
      process.exitCode = 1;
    }
  }
}
