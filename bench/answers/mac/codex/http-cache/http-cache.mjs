// http-cache.mjs — Node.js 22
// Returns a Response. Successful responses are cached for one hour.
// Filenames contain a readable host/path plus a hash of the complete URL.
// Cache files contain response metadata and a base64-encoded body.

import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const CACHE_DIR = resolve(".cache");
const TTL_MS = 60 * 60 * 1000;

function cachePath(url) {
  const label = `${url.hostname}${url.pathname}`.replace(/[^a-zA-Z0-9._-]+/g, "-").slice(0, 100);
  const hash = createHash("sha256").update(url.href).digest("hex");

  // ASCII names work on macOS and Linux; the hash distinguishes URLs
  // even on case-insensitive filesystems.
  return join(CACHE_DIR, `http-${label}-${hash}.json`);
}

async function readCached(file, url) {
  try {
    const entry = JSON.parse(await readFile(file, "utf8"));
    const age = Date.now() - entry.storedAt;

    if (
      entry.version !== 1 ||
      entry.url !== url ||
      !Number.isFinite(entry.storedAt) ||
      age < 0 ||
      age >= TTL_MS ||
      !Number.isInteger(entry.status) ||
      entry.status < 200 ||
      entry.status > 299 ||
      typeof entry.body !== "string" ||
      !Array.isArray(entry.headers)
    ) {
      return null;
    }

    const headers = new Headers(entry.headers);

    // Node's fetch decodes compressed response bodies.
    headers.delete("content-encoding");
    headers.delete("content-length");

    const body = [204, 205].includes(entry.status) ? null : Buffer.from(entry.body, "base64");

    return new Response(body, {
      status: entry.status,
      statusText: entry.statusText,
      headers,
    });
  } catch {
    // Missing, unreadable, or invalid entries are cache misses.
    return null;
  }
}

async function writeCached(file, entry) {
  const temporary = `${file}.${randomUUID()}.tmp`;

  try {
    await mkdir(CACHE_DIR, { recursive: true, mode: 0o700 });
    await writeFile(temporary, JSON.stringify(entry), {
      flag: "wx",
      mode: 0o600,
    });
    // Atomic replacement on macOS and Linux prevents partial reads.
    await rename(temporary, file);
  } finally {
    await unlink(temporary).catch(() => {});
  }
}

/**
 * Fetch a URL using GET, reusing successful responses for one hour.
 * Cache failures fall back to the network; network failures propagate.
 * Cached Responses preserve status, headers, and body, but not fetch-only
 * metadata such as response.url or response.redirected.
 */
export async function cachedFetch(url) {
  const parsed = new URL(url);

  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new TypeError("cachedFetch only supports HTTP and HTTPS URLs");
  }

  // Fragments are never sent to the server.
  parsed.hash = "";

  const key = parsed.href;
  const file = cachePath(parsed);
  const cached = await readCached(file, key);
  if (cached) return cached;

  const response = await fetch(key);
  if (!response.ok) return response;

  try {
    const body = Buffer.from(await response.clone().arrayBuffer());

    await writeCached(file, {
      version: 1,
      url: key,
      storedAt: Date.now(),
      status: response.status,
      statusText: response.statusText,
      headers: [...response.headers],
      body: body.toString("base64"),
    });
  } catch {
    // Caching is best-effort; return the original network response.
  }

  return response;
}
