const assert = require("node:assert/strict");
const { test } = require("node:test");
const { spawnSync } = require("node:child_process");
const { resolve } = require("node:path");

const runner = import("../../scripts/run-clpr.mjs");

test("the two fixture files contain every documented case exactly once", async () => {
  const { expected, verify } = await runner;
  const ids = (prefix, count) =>
    Array.from(
      { length: count },
      (_, i) => prefix + String(i + 1).padStart(2, "0"),
    );
  const documented = [...ids("H", 10), ...ids("M", 13)];
  assert.deepEqual([...expected].sort(), documented);
  verify(documented.map((id) => [id, true]));
});

test("a missing, duplicate, skipped or unexpected case fails the run", async () => {
  const { expected, verify } = await runner;
  const complete = expected.map((id) => [id, true]);
  assert.throws(() => verify(complete.slice(1)), /Missing.*H01/);
  assert.throws(() => verify([...complete, complete[0]]), /duplicate/);
  assert.throws(
    () => verify([["H01", false], ...complete.slice(1)]),
    /skipped/,
  );
  assert.throws(() => verify([...complete, ["M99", true]]), /Unexpected/);
});

test("Vitest counts only shared assertions and preserves pending cases", async () => {
  const { jsResults } = await runner;
  const assertionResults = [
    { title: "other test", status: "passed" },
    { title: "shared fixture H07", status: "passed" },
    { title: "shared fixture M06", status: "pending" },
  ];
  assert.deepEqual(
    jsResults(JSON.stringify({ testResults: [{ assertionResults }] })),
    [
      ["H07", true],
      ["M06", false],
    ],
  );
});

test("Go counts terminal subtest events only", async () => {
  const { goResults } = await runner;
  const report = [
    { Action: "pass", Test: "TestClprSharedProofFixtures" },
    { Action: "run", Test: "TestClprSharedProofFixtures/H01" },
    { Action: "pass", Test: "TestClprSharedProofFixtures/H01" },
    { Action: "skip", Test: "TestClprSharedMirrorFixtures/M01" },
    { Action: "fail", Test: "TestClprSharedMirrorFixtures/M02" },
  ];
  assert.deepEqual(
    goResults(report.map((event) => JSON.stringify(event)).join("\n")),
    [
      ["H01", true],
      ["M01", false],
      ["M02", false],
    ],
  );
});

test("Gradle requires passing test cases, even when the suite claims success", async () => {
  const { javaResults } = await runner;
  const xml =
    '<testsuite failures="0"><testcase name="H10"/><testcase name="M01"><failure/></testcase><testcase name="M02"><skipped/></testcase></testsuite>';
  assert.deepEqual(javaResults(xml), [
    ["H10", true],
    ["M01", false],
    ["M02", false],
  ]);
});

test("an empty run cannot claim compatibility", () => {
  const result = spawnSync(
    process.execPath,
    [resolve(__dirname, "../../scripts/run-clpr.mjs")],
    { encoding: "utf8" },
  );
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Supply SDK checkout paths/);
});
