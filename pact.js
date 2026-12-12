/* ChangePact: dependency-free JSON change contracts. */
"use strict";
(function expose(factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else window.ChangePact = api;
})(function makeAPI() {
  const LIMIT = 512 * 1024, NODES = 32000, DEPTH = 64;
  class ExactNumber {
    constructor(token) {
      const match = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(token);
      const [, sign, whole, frac = "", exp = "0"] = match;
      if (whole.length + frac.length > 1024 || exp.length > 7 || Math.abs(Number(exp)) > 100000)
        throw new Error("Number is outside the supported size limits.");
      let digits = (whole + frac).replace(/^0+/, "");
      const scale = Number(exp) - frac.length;
      const tails = digits.length - digits.replace(/0+$/, "").length;
      if (tails) digits = digits.slice(0, -tails);
      this.key = digits ? sign + digits + "e" + (scale + tails) : "0";
    }
  }
  function parse(text) {
    if (typeof text !== "string" || text.length > LIMIT)
      throw new Error("JSON input exceeds 512 KiB of text.");
    const str = /"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/y;
    const num = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
    const ws = /[ \n\t\r]*/y;
    let pos = 0, nodes = 0;
    function error(message = "Invalid JSON.") {
      // No source excerpt or property name: errors are safe to log.
      throw new Error(message + " Character " + (pos + 1) + ".");
    }
    function skip() { ws.lastIndex = pos; ws.exec(text); pos = ws.lastIndex; }
    function quoted() {
      str.lastIndex = pos;
      const token = str.exec(text);
      if (!token) error();
      pos = str.lastIndex;
      return JSON.parse(token[0]);
    }
    function read(depth) {
      if (++nodes > NODES || depth > DEPTH) error("JSON nesting or size limit exceeded.");
      skip();
      if (text[pos] === '"') return quoted();
      if (text[pos] === "{") {
        const out = Object.create(null);
        pos++; skip();
        if (text[pos] === "}") { pos++; return out; }
        while (true) {
          const key = quoted();
          if (Object.hasOwn(out, key)) error("Duplicate JSON object key.");
          skip(); if (text[pos++] !== ":") error();
          out[key] = read(depth + 1);
          skip();
          const next = text[pos++];
          if (next === "}") return out;
          if (next !== ",") error();
          skip();
        }
      }
      if (text[pos] === "[") {
        const out = [];
        pos++; skip();
        if (text[pos] === "]") { pos++; return out; }
        while (true) {
          out.push(read(depth + 1));
          skip();
          const next = text[pos++];
          if (next === "]") return out;
          if (next !== ",") error();
        }
      }
      for (const [word, value] of [["true", true], ["false", false], ["null", null]]) {
        if (text.startsWith(word, pos)) { pos += word.length; return value; }
      }
      num.lastIndex = pos;
      const number = num.exec(text);
      if (!number) error();
      pos = num.lastIndex;
      return new ExactNumber(number[0]);
    }
    const value = read(0);
    skip(); if (pos !== text.length) error();
    return value;
  }
  const object = value => Boolean(value && typeof value === "object" &&
    !Array.isArray(value) && !(value instanceof ExactNumber));
  const esc = key => key.replaceAll("~", "~0").replaceAll("/", "~1");
  const validPointer = p => typeof p === "string" && p.length <= 2048 &&
    (p === "" || (p.startsWith("/") && !/~(?![01])/.test(p)));
  function rules(spec) {
    const keys = ["allow", "allowUnder", "require"];
    if (!object(spec) || Object.keys(spec).some(k => !keys.includes(k)))
      throw new Error("Contract must be an object with allow, allowUnder, and/or require lists.");
    const out = Object.create(null);
    for (const key of keys) {
      const list = spec[key] ?? [];
      if ((Object.hasOwn(spec, key) && spec[key] === null) || !Array.isArray(list) ||
          list.length > 512 || list.some(p => !validPointer(p)) || list.length !== new Set(list).size)
        throw new Error(key + " must contain up to 512 unique JSON Pointers.");
      out[key] = new Set(list);
    }
    return out;
  }
  function equal(a, b) {
    if (a === b) return true;
    if (a instanceof ExactNumber || b instanceof ExactNumber)
      return a instanceof ExactNumber && b instanceof ExactNumber && a.key === b.key;
    if (Array.isArray(a) || Array.isArray(b))
      return Array.isArray(a) && Array.isArray(b) && a.length === b.length &&
        a.every((v, i) => equal(v, b[i]));
    if (object(a) && object(b)) {
      const keys = Object.keys(a);
      return keys.length === Object.keys(b).length &&
        keys.every(k => Object.hasOwn(b, k) && equal(a[k], b[k]));
    }
    return false;
  }
  function compare(a, b, path, changes) {
    if (object(a) && object(b)) {
      const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
      for (const key of keys) {
        const child = path + "/" + esc(key);
        if (!Object.hasOwn(a, key)) changes.push({ path: child, op: "add" });
        else if (!Object.hasOwn(b, key)) changes.push({ path: child, op: "remove" });
        else compare(a[key], b[key], child, changes);
      }
    } else if (!equal(a, b)) changes.push({path, op: "replace"});
  }
  function tryParse(text, label) {
    try { return parse(text); }
    catch (error) { throw new Error(label + ": " + error.message); }
  }
  function permittedTree(path, roots) {
    for (;;) {
      if (roots.has(path)) return true;
      const cut = path.lastIndexOf("/");
      if (cut < 0) return false;
      path = path.slice(0, cut);
    }
  }
  function check(before, after, spec) {
    const pact = rules(tryParse(spec, "Contract"));
    const changes = [];
    compare(tryParse(before, "Before"), tryParse(after, "After"), "", changes);
    const seen = new Set();
    let allowed = 0;
    for (const change of changes) {
      const path = change.path;
      const permitted = pact.allow.has(path) || pact.require.has(path) ||
        permittedTree(path, pact.allowUnder);
      change.allowed = permitted;
      if (permitted) allowed++;
      seen.add(path);
    }
    const missing = [...pact.require].filter(p => !seen.has(p)).sort();
    const counts = { allowed, unexpected: changes.length - allowed, missing: missing.length };
    return {schema: "changepact/v1", pass: counts.unexpected === 0 && !counts.missing, counts, changes, missing};
  }
  function receipt(result, countsOnly = true) {
    const output = {schema: result.schema, pass: result.pass, counts: {...result.counts}};
    if (!countsOnly) {
      output.changes = result.changes.map(({path, op, allowed}) => ({path, op, allowed}));
      output.missing = [...result.missing];
    }
    return output;
  }
  return Object.freeze({ check, receipt, LIMIT });
});
