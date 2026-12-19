import { createReadStream } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

// Count LF-delimited lines (including CRLF), plus any unterminated final line.
// An empty file has zero lines.
export async function countLines(file) {
  let count = 0;
  let lastByte;

  for await (const chunk of createReadStream(file)) {
    for (const byte of chunk) {
      if (byte === 0x0a) count++;
    }
    lastByte = chunk[chunk.length - 1];
  }

  return count + (lastByte !== undefined && lastByte !== 0x0a ? 1 : 0);
}

const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMain) {
  const files = process.argv.slice(2);

  if (files.length === 0) {
    console.error("Usage: node count-lines.mjs <file> [file ...]");
    process.exitCode = 1;
  }

  for (const file of files) {
    try {
      console.log(`${await countLines(file)}\t${file}`);
    } catch (error) {
      console.error(`${file}: ${error.message}`);
      process.exitCode = 1;
    }
  }
}
