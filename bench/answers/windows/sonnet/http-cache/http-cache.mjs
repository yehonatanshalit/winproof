// http-cache.mjs
// Node.js 22 – on-disk HTTP response cache.
//
// cachedFetch(url) returns the response body as a Buffer.
// Bodies are stored in ./.cache (relative to the current working directory)
// in files named like:
//   example.com_api_users_page-2--3f9a1c0b7d.body
// i.e. a readable "host + path + query" slug, followed by a short hash of the
// full URL so that different URLs never collide. Entries are reused for one hour.

import { createHash } from "node:crypto";
import { mkdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";

const CACHE_DIR = join(process.cwd(), ".cache");
const MAX_AGE_MS = 60 * 60 * 1000; // one hour
const MAX_SLUG_LENGTH = 100;

function cacheFileName(href) {
  const u = new URL(href);
  const readable = `${u.host}${u.pathname}${u.search}`;

  const slug = readable
    .replace(/[^A-Za-z0-9.-]+/g, "_") // safe on Windows, macOS and Linux
    .replace(/_{2,}/g, "_")
    .replace(/^[_.]+|[_.]+$/g, "")
    .slice(0, MAX_SLUG_LENGTH);

  const hash = createHash("sha256").update(href).digest("hex").slice(0, 10);
  return `${slug || "index"}--${hash}.body`;
}

export async function cachedFetch(url) {
  const parsed = new URL(url);
  parsed.hash = ""; // fragments are never sent to the server
  const href = parsed.href;

  const file = join(CACHE_DIR, cacheFileName(href));

  // Reuse the cached body if it is younger than one hour.
  try {
    const info = await stat(file);
    if (Date.now() - info.mtimeMs < MAX_AGE_MS) {
      return await readFile(file);
    }
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }

  const response = await fetch(href);
  if (!response.ok) {
    throw new Error(`Request failed: ${response.status} ${response.statusText} (${href})`);
  }
  const body = Buffer.from(await response.arrayBuffer());

  // Write atomically: temp file first, then rename into place.
  await mkdir(CACHE_DIR, { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  try {
    await writeFile(tmp, body);
    await rename(tmp, file);
  } catch (err) {
    await unlink(tmp).catch(() => {});
    throw err;
  }

  return body;
}
