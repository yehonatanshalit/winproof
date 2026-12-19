import { createHash } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const CACHE_DIR = path.resolve(process.cwd(), ".cache");
const TTL_MS = 60 * 60 * 1000; // one hour

// Builds a readable file name from the URL (host + path + query), with a short
// hash suffix so that different URLs never collide after sanitizing.
function cacheFileFor(url) {
  const u = new URL(url);
  const readable = `${u.host}${u.pathname}${u.search}`
    .replace(/^\/+|\/+$/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .slice(0, 120);
  const hash = createHash("sha256").update(url).digest("hex").slice(0, 12);
  return path.join(CACHE_DIR, `${readable}__${hash}.txt`);
}

export async function cachedFetch(url) {
  const file = cacheFileFor(url);

  try {
    const info = await stat(file);
    if (Date.now() - info.mtimeMs < TTL_MS) {
      return await readFile(file, "utf8");
    }
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Request failed: ${res.status} ${res.statusText} for ${url}`);
  }

  const body = await res.text();
  await mkdir(CACHE_DIR, { recursive: true });
  await writeFile(file, body, "utf8");
  return body;
}
