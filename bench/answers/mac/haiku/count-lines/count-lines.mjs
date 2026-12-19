#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Count the lines in a file. A final line without a trailing newline
 * still counts as a line; an empty file has 0 lines.
 * @param {string} file
 * @returns {Promise<number>}
 */
export async function countLines(file) {
  const buf = await readFile(file);
  if (buf.length === 0) return 0;

  let count = 0;
  for (let i = 0; i < buf.length; i++) {
    if (buf[i] === 0x0a) count++; // '\n'
  }
  if (buf[buf.length - 1] !== 0x0a) count++;
  return count;
}

const isMain =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const files = process.argv.slice(2);

  if (files.length === 0) {
    console.error("Usage: node count-lines.mjs <file> [file...]");
    process.exit(1);
  }

  let exitCode = 0;
  for (const file of files) {
    try {
      const n = await countLines(file);
      console.log(`${n}\t${file}`);
    } catch (err) {
      console.error(`Error reading ${file}: ${err.message}`);
      exitCode = 1;
    }
  }
  process.exitCode = exitCode;
}
