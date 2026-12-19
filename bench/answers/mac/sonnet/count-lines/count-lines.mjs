#!/usr/bin/env node
import { createReadStream, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * Count the lines in a file.
 * Counts "\n" bytes (so LF and CRLF both work), and counts a final line
 * that has no trailing newline. An empty file has 0 lines.
 * Streams the file, so large files are fine.
 *
 * @param {string} file
 * @returns {Promise<number>}
 */
export async function countLines(file) {
  let count = 0;
  let lastByte = null;

  for await (const chunk of createReadStream(file)) {
    let i = -1;
    while ((i = chunk.indexOf(0x0a, i + 1)) !== -1) count++;
    lastByte = chunk[chunk.length - 1];
  }

  if (lastByte !== null && lastByte !== 0x0a) count++;
  return count;
}

function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

async function main(files) {
  if (files.length === 0) {
    console.error("Usage: node count-lines.mjs <file> [file...]");
    return 2;
  }

  let exitCode = 0;
  for (const file of files) {
    try {
      console.log(`${await countLines(file)} ${file}`);
    } catch (err) {
      console.error(`count-lines: ${file}: ${err.message}`);
      exitCode = 1;
    }
  }
  return exitCode;
}

if (isMainModule()) {
  process.exitCode = await main(process.argv.slice(2));
}
