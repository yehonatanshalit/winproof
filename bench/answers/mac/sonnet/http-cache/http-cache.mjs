// http-cache.mjs
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, stat, writeFile, rm } from "node:fs/promises";
import path from "node:path";

const CACHE_DIR = path.resolve(process.cwd(), ".cache");
const TTL_MS = 60 * 60 * 1000; // one hour
const MAX_SLUG_LENGTH = 100;

/**
 * Build a readable, filesystem-safe file name for a URL.
 * Example: https://Example.com/api/users?page=2 -> example.com_api_users_page-2--3f9a1c7e5b2d.body
 *
 * - The slug is lowercase, so names behave the same on case-insensitive (macOS)
 *   and case-sensitive (Linux) filesystems.
 * - Only [a-z0-9._-] survive, so the name is valid on every OS.
 * - A hash of the exact URL is appended, so URLs that produce the same slug
 *   (or differ only by case) never share a file.
 */
function cacheFileName(url) {
  const u = new URL(url);
  const readable = `${u.host}${u.pathname}${u.search}`
    .toLowerCase()
    .replace(/[^a-z0-9.-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^[._]+|[._]+$/g, "")
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/[._]+$/g, "");

  const hash = createHash("sha256").update(u.href).digest("hex").slice(0, 12);
  return `${readable || "root"}--${hash}.body`;
}

async function readFresh(file) {
  try {
    const info = await stat(file);
    if (Date.now() - info.mtimeMs >= TTL_MS) return null;
    return await readFile(file);
  } catch (err) {
    if (err.code === "ENOENT") return null;
    throw err;
  }
}

/**
 * Fetch a URL, caching successful response bodies on disk for one hour.
 * Always resolves to a Response. For cache hits it contains the stored body
 * (status 200, with an `x-cache: HIT` header); other metadata is not stored.
 */
export async function cachedFetch(url) {
  const href = new URL(url).href;
  const file = path.join(CACHE_DIR, cacheFileName(href));

  const cached = await readFresh(file);
  if (cached) {
    return new Response(cached, { status: 200, headers: { "x-cache": "HIT" } });
  }

  const response = await fetch(href);
  if (!response.ok) return response; // never cache errors

  const body = Buffer.from(await response.arrayBuffer());

  // Write atomically so concurrent runs never read a half-written file.
  await mkdir(CACHE_DIR, { recursive: true });
  const tmp = `${file}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await writeFile(tmp, body);
    await rename(tmp, file);
  } catch (err) {
    await rm(tmp, { force: true });
    throw err;
  }

  const headers = new Headers(response.headers);
  // The body is already decoded and its length may differ from the wire values.
  headers.delete("content-encoding");
  headers.delete("content-length");
  headers.set("x-cache", "MISS");
  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
