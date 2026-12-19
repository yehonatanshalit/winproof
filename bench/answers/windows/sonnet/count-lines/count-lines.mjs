import { createReadStream, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * Counts the lines in a file. Lines are separated by "\n" (so "\r\n" works too).
 * A final line without a trailing newline is counted, and an empty file has 0 lines.
 * @param {string | URL} file
 * @returns {Promise<number>}
 */
export async function countLines(file) {
  let count = 0;
  let lastByte = -1;

  for await (const chunk of createReadStream(file)) {
    let i = -1;
    while ((i = chunk.indexOf(10, i + 1)) !== -1) count++;
    lastByte = chunk[chunk.length - 1];
  }

  if (lastByte !== -1 && lastByte !== 10) count++;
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

if (isMainModule()) {
  const files = process.argv.slice(2);

  if (files.length === 0) {
    console.error("Usage: node count-lines.mjs <file> [file...]");
    process.exitCode = 1;
  } else {
    for (const file of files) {
      try {
        console.log(`${await countLines(file)} ${file}`);
      } catch (err) {
        console.error(`count-lines: ${file}: ${err.message}`);
        process.exitCode = 1;
      }
    }
  }
}
