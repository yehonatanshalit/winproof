import { createHash } from "node:crypto";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const CACHE_DIR = path.resolve(process.cwd(), ".cache");
const MAX_AGE_MS = 60 * 60 * 1000;
const MAX_SLUG_LENGTH = 100;

// Builds a readable file name from the URL. The slug keeps the URL recognisable,
// and the short hash keeps names unique and avoids clashes after truncation.
// Only characters that are valid on macOS, Linux and Windows are kept.
function fileNameFor(url) {
  const hash = createHash("sha256").update(url).digest("hex").slice(0, 12);
  const slug = url
    .replace(/^[a-z][a-z0-9+.-]*:\/\//i, "")
    .replace(/[^a-zA-Z0-9._=&-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/_+$/, "");
  return `${slug || "root"}__${hash}.body`;
}

/**
 * Fetches a URL and returns its body as text.
 * Successful responses are stored in ./.cache and reused for one hour.
 * Failed responses are not cached.
 */
export async function cachedFetch(url) {
  const file = path.join(CACHE_DIR, fileNameFor(url));

  try {
    const { mtimeMs } = await stat(file);
    if (Date.now() - mtimeMs < MAX_AGE_MS) {
      return await readFile(file, "utf8");
    }
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Request failed for ${url}: ${response.status} ${response.statusText}`);
  }
  const body = await response.text();

  await mkdir(CACHE_DIR, { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, body, "utf8");
  await rename(tmp, file);

  return body;
}
