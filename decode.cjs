#!/usr/bin/env node
// Keep stdout machine-readable. Exit 2 signals a suspect or empty capture.
const fs = require("node:fs");
const UART = require("./web/decoder.js");
const [, , file, rate] = process.argv;
try {
  if (!file || !rate || process.argv.length !== 4)
    throw Error("Usage: node decode.cjs capture.csv <baud|auto>");
  const stat = fs.statSync(file);
  if (!stat.isFile() || stat.size > 4194304) throw Error("Expected a file of up to 4 MiB");
  const rows = UART.parse(fs.readFileSync(file, "utf8"));
  const baud = rate === "auto" ? UART.estimate(rows) : Number(rate);
  if (baud === null) throw Error("Ambiguous baud rate. Supply an explicit integer.");
  const frames = UART.decode(rows, baud);
  const bad = frames.filter(f=>f.status !== "ok").length;
  console.log(UART.toCSV(frames));
  console.error("baud=%d events=%d valid=%d flagged=%d", baud, frames.length, frames.length-bad, bad);
  if (!frames.length || bad) process.exitCode = 2;
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
}
