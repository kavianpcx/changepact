"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync, spawnSync } = require("node:child_process");
const { readFileSync, mkdtempSync, writeFileSync, rmSync } = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { check, receipt, LIMIT } = require("../pact.js");
const root = join(__dirname, "..");
const example = name => readFileSync(join(root, "examples", name + ".json"), "utf8");

test("exact paths detect a harmless allowed edit, surprise, and missed requirement", () => {
  const match = check(...["before", "after", "pact"].map(example));
  assert.equal(match.pass, false);
  assert.deepEqual(match.counts, {allowed: 2, unexpected: 1, missing: 1});
  assert.deepEqual(match.missing, ["/release/version"]);
  assert.deepEqual(match.changes.filter(x => !x.allowed), [{path: "/service/debug", op: "replace", allowed: false}]);
});
test("required paths are allowed, subtree matching respects boundaries", () => {
  const a = '{"app":{"x":1},"apps":{"x":1},"name":"old"}', b = '{"app":{"x":2},"apps":{"x":2},"name":"new"}';
  const r = check(a, b, '{"require":["/name"],"allowUnder":["/app"]}');
  assert.deepEqual(r.counts, {allowed: 2, unexpected: 1, missing: 0});
  assert.equal(r.changes.find(x => x.path === "/apps/x").allowed, false);
  assert.equal(check(a, b, '{"allowUnder":[""]}').pass, true);
});
test("stable escaping, empty keys, prototype-looking keys and type changes", () => {
  const r = check('{"__proto__":0,"a/b":{"~":true},"":[]}', '{"__proto__":1,"a/b":{"~":false},"":{}}',
    '{"require":["/__proto__","/a~1b/~0","/"]}');
  assert.equal(r.pass, true);
  assert.deepEqual(r.changes.map(x => x.path), ["/", "/__proto__", "/a~1b/~0"]);
  assert.equal({}.polluted, undefined);
  assert.throws(() => check('{}', '{}', '{"allow":["/bad~2"]}'), /JSON Pointers/);
});
test("order and formatting are ignored; arrays, added and removed subtrees are atomic", () => {
  assert.equal(check('{"b":2,"a":[{"y":0,"x":1}]}', '{"a":[{"x":1,"y":0}],"b":2}', '{}').pass, true);
  const x = check('{"array":[1,2],"removed":{"private":"x"}}', '{"array":[2,1],"added":{"private":"y"}}',
    '{"require":["/array","/added","/removed"]}');
  assert.deepEqual(x.changes.map(v => v.op), ["add","replace","remove"]);
  assert.equal(x.pass, true);
});
test("exact decimal comparison preserves huge integers and subnormal values", () => {
  assert.equal(check('9007199254740992','9007199254740993','{}').pass, false);
  assert.equal(check('1e-500','0','{}').pass, false);
  assert.equal(check('12.1000e+1','121','{}').pass, true);
  assert.equal(check('-0.000','0','{}').pass, true);
  assert.throws(() => check('1e999999','0','{}'), /size limits/);
});
test("duplicate keys, malformed documents, limits and unknown contract fields fail", () => {
  assert.throws(() => check('{"private":1,"pri\\u0076ate":2}','{}','{}'),
    error => /Duplicate JSON object key/.test(error.message) && !error.message.includes("private"));
  for (const bad of ['[1,]', '{"a":1,}', '{"a":NaN}', '[01]', '"bad\\q"', '{} false', '']) {
    assert.throws(() => check(bad,'{}','{}'), /Invalid JSON/);
  }
  assert.throws(() => check('0','0','{"require":null}'), /unique JSON Pointers/);
  assert.throws(() => check('0','0','{"typo":[]}'), /Contract must/);
  assert.throws(() => check('['.repeat(65)+'0'+']'.repeat(65),'0','{}'), /nesting/);
  assert.throws(() => check(' '.repeat(LIMIT+1),'0','{}'), /512 KiB/);
});
test("receipts never output values; default omits key names as well", () => {
  const got = check('{"confidential-key":"DEMO-OLD"}','{"confidential-key":"DEMO-NEW"}','{}');
  assert.equal(JSON.stringify(receipt(got)).includes("confidential-key"), false);
  assert.equal(JSON.stringify(receipt(got, false)).includes("confidential-key"), true);
  assert.equal(JSON.stringify(receipt(got, false)).includes("DEMO-"), false);
});
test("command output and failure codes are usable in pipelines", () => {
  const args = ["check.cjs", ...["before", "after", "pact"].map(n => "examples/"+n+".json")];
  const r = spawnSync(process.execPath, args, {cwd:root, encoding:"utf8"});
  assert.equal(r.status, 1);
  assert.equal(JSON.parse(r.stdout).changes, undefined);
  const dir = mkdtempSync(join(tmpdir(), "changepact-"));
  try {
    const equal = join(dir, "rule.json");
    writeFileSync(equal, "{}");
    const ok = execFileSync(process.execPath, ["check.cjs", args[1], args[1], equal], {cwd:root, encoding:"utf8"});
    assert.equal(JSON.parse(ok).pass, true);
    const privateName = join(dir, "PRIVATE-name-do-not-log");
    const err = spawnSync(process.execPath, ["check.cjs", privateName, args[2], args[3]], {cwd:root, encoding:"utf8"});
    assert.equal(err.status, 2);
    assert.equal(err.stderr.includes("PRIVATE"), false);
  } finally { rmSync(dir, {recursive:true, force:true}); }
});
