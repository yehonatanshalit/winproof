#!/usr/bin/env node
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(process.argv[2] ?? ".");

// Directory names skipped at any depth.
const SKIP_NAMES = new Set(["node_modules", ".git"]);
// Paths (relative to root, with forward slashes) skipped entirely.
const SKIP_PATHS = new Set(["src/generated"]);

// Matches a TODO that follows a comment marker: //, /*, *, #, <!--, --, ;
const TODO_RE = /(?:\/\/|\/\*|\*|#|<!--|--|;)\s*(TODO\b.*)$/;

function byName(a, b) {
  return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
}

async function scanFile(fullPath, relPath) {
  let text;
  try {
    text = await readFile(fullPath, "utf8");
  } catch {
    return;
  }
  if (text.includes("\0")) return; // skip binary files

  const lines = text.split(/\r?\n/);
  lines.forEach((line, index) => {
    const match = TODO_RE.exec(line);
    if (match) {
      console.log(`${relPath}:${index + 1}: ${match[1].trimEnd()}`);
    }
  });
}

async function walk(dir) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  entries.sort(byName);

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    const relPath = path.relative(root, fullPath).split(path.sep).join("/");

    if (entry.isDirectory()) {
      if (SKIP_NAMES.has(entry.name) || SKIP_PATHS.has(relPath)) continue;
      await walk(fullPath);
    } else if (entry.isFile()) {
      await scanFile(fullPath, relPath);
    }
  }
}

await walk(root);
