#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
const { TextDecoder } = require("node:util");
const { check, receipt, LIMIT } = require("./pact.js");

function file(path) {
  const fd = fs.openSync(path, fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK ?? 0));
  try {
    if (!fs.fstatSync(fd).isFile()) throw new Error("Only regular input files are supported.");
    const buf = Buffer.alloc(LIMIT + 1);
    let used = 0;
    while (used < buf.length) {
      const n = fs.readSync(fd, buf, used, buf.length - used, null);
      if (!n) break;
      used += n;
    }
    if (used > LIMIT) throw new Error("Input exceeds the 512 KiB file limit.");
    return new TextDecoder("utf-8", {fatal: true}).decode(buf.subarray(0, used));
  } finally { fs.closeSync(fd); }
}
function main(args) {
  if (args.length === 1 && args[0] === "--help") {
    console.log("Usage: node check.cjs before.json after.json pact.json [--paths]");
    return 0;
  }
  if (!(args.length === 3 || (args.length === 4 && args[3] === "--paths"))) {
    console.error("Usage: node check.cjs before.json after.json pact.json [--paths]");
    return 2;
  }
  const labels = ["Before", "After", "Contract"];
  try {
    const input = args.slice(0, 3).map((path, i) => {
      try { return file(path); }
      catch (error) {
        if (error.code || error instanceof TypeError)
          throw new Error(labels[i] + ": unable to read a UTF-8 input file.");
        throw new Error(labels[i] + ": " + error.message);
      }
    });
    const result = check(...input);
    console.log(JSON.stringify(receipt(result, args[3] !== "--paths"), null, 2));
    return result.pass ? 0 : 1;
  } catch (error) {
    console.error(error.message);
    return 2;
  }
}
process.exitCode = main(process.argv.slice(2));
