#!/usr/bin/env node
// Usage: node find-todos.mjs [folder]
// Prints every TODO comment as path:line: text (paths relative to the folder).

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const SKIP_DIR_NAMES = new Set(["node_modules", ".git"]);
const SKIP_REL_PATH = "src/generated";

// A TODO that appears after a common comment marker: //, /*, *, #, <!--, --
const TODO_RE = /(?:\/\/|\/\*|^\s*\*|#|<!--|--).*?\b(TODO\b.*)$/;

const root = path.resolve(process.argv[2] ?? ".");

function toPosix(p) {
  return p.split(path.sep).join("/");
}

function shouldSkipDir(name, relPosix) {
  if (SKIP_DIR_NAMES.has(name)) return true;
  return relPosix === SKIP_REL_PATH || relPosix.endsWith(`/${SKIP_REL_PATH}`);
}

async function* walk(dir) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (err) {
    console.error(`Cannot read ${dir}: ${err.message}`);
    return;
  }

  // Sort with plain code-unit comparison so output is identical on macOS and Linux.
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    const rel = toPosix(path.relative(root, full));

    if (entry.isDirectory()) {
      if (shouldSkipDir(entry.name, rel)) continue;
      yield* walk(full);
    } else if (entry.isFile()) {
      yield { full, rel };
    }
    // Symlinks and other special files are ignored to avoid cycles.
  }
}

async function scanFile({ full, rel }) {
  let buf;
  try {
    buf = await readFile(full);
  } catch (err) {
    console.error(`Cannot read ${rel}: ${err.message}`);
    return [];
  }

  // Skip binary files.
  if (buf.includes(0)) return [];

  const results = [];
  const lines = buf.toString("utf8").split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const match = TODO_RE.exec(lines[i]);
    if (match) {
      results.push(`${rel}:${i + 1}: ${match[1].trim()}`);
    }
  }
  return results;
}

async function main() {
  for await (const file of walk(root)) {
    const found = await scanFile(file);
    for (const line of found) console.log(line);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
