import { createReadStream } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

// Count LF-delimited lines, including a final unterminated line.
// Empty files have zero lines; CRLF endings count as one line.
export async function countLines(file) {
  let count = 0;
  let lastByte;

  for await (const chunk of createReadStream(file)) {
    for (const byte of chunk) {
      if (byte === 0x0a) count++;
    }
    if (chunk.length) lastByte = chunk[chunk.length - 1];
  }

  return count + (lastByte !== undefined && lastByte !== 0x0a ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  for (const file of process.argv.slice(2)) {
    try {
      console.log(`${await countLines(file)}\t${file}`);
    } catch (error) {
      console.error(`${file}: ${error.message}`);
      process.exitCode = 1;
    }
  }
}
