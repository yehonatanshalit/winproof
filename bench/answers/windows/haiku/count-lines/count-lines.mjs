import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

export async function countLines(file) {
  const text = await readFile(file, "utf8");
  if (text.length === 0) return 0;

  let count = 0;
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) count++;
  }
  if (!text.endsWith("\n")) count++;
  return count;
}

const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMain) {
  const files = process.argv.slice(2);
  let failed = false;

  for (const file of files) {
    try {
      console.log(`${await countLines(file)} ${file}`);
    } catch (err) {
      failed = true;
      console.error(`${file}: ${err.message}`);
    }
  }

  process.exitCode = failed ? 1 : 0;
}
