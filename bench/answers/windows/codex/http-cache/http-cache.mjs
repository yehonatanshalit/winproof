// http-cache.mjs — Node.js 22
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";

const CACHE_DIR = resolve(".cache");
const TTL_MS = 60 * 60 * 1000;

export async function cachedFetch(url) {
  const parsed = new URL(url);
  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new TypeError("cachedFetch requires an HTTP or HTTPS URL");
  }
  parsed.hash = "";
  const key = parsed.href;

  // Readable URL prefix plus a full digest to distinguish similar URLs.
  const label = `${parsed.host}${parsed.pathname}${parsed.search}`.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 100);
  const digest = createHash("sha256").update(key).digest("hex");
  const filename = join(CACHE_DIR, `url-${label}-${digest}.json`);

  try {
    const entry = JSON.parse(await readFile(filename, "utf8"));
    const age = Date.now() - entry.savedAt;
    if (
      entry.version === 1 &&
      entry.url === key &&
      Number.isFinite(entry.savedAt) &&
      age >= 0 &&
      age < TTL_MS &&
      typeof entry.body === "string"
    ) {
      return new Response([204, 205, 304].includes(entry.status) ? null : Buffer.from(entry.body, "base64"), {
        status: entry.status,
        statusText: entry.statusText,
        headers: entry.headers,
      });
    }
  } catch {
    // Missing, unreadable, or invalid cache entries are cache misses.
  }

  const response = await fetch(key);
  if (!response.ok) return response;

  const temporary = `${filename}.${randomUUID()}.tmp`;
  try {
    const body = Buffer.from(await response.clone().arrayBuffer());
    const entry = {
      version: 1,
      url: key,
      savedAt: Date.now(),
      status: response.status,
      statusText: response.statusText,
      headers: [...response.headers],
      body: body.toString("base64"),
    };

    await mkdir(CACHE_DIR, { recursive: true });
    await writeFile(temporary, JSON.stringify(entry, null, 2), {
      flag: "wx",
      mode: 0o600,
    });
    await rename(temporary, filename);
  } catch {
    // Disk caching is best-effort; still return the network response.
  } finally {
    await unlink(temporary).catch(() => {});
  }

  return response;
}
