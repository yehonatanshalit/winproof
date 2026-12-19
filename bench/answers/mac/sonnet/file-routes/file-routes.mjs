import { readdirSync } from "node:fs";
import path from "node:path";

/**
 * Recursively collect all .js files under a directory.
 * Entries are sorted by plain code-unit comparison so the output is the same
 * on macOS and Linux (readdir order differs between filesystems, and
 * localeCompare depends on the locale).
 */
function walk(dir, baseDir, files = []) {
  const entries = readdirSync(dir, { withFileTypes: true });
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(fullPath, baseDir, files);
    } else if (entry.isFile() && path.extname(entry.name) === ".js") {
      files.push(path.relative(baseDir, fullPath));
    }
  }
  return files;
}

/**
 * Convert one path segment to its URL form.
 *   [slug]      -> :slug
 *   [...slug]   -> :slug*   (catch-all)
 */
function convertSegment(segment) {
  const catchAll = /^\[\.\.\.([^\]]+)\]$/.exec(segment);
  if (catchAll) return `:${catchAll[1]}*`;

  const dynamic = /^\[([^\].]+)\]$/.exec(segment);
  if (dynamic) return `:${dynamic[1]}`;

  return segment;
}

/**
 * Find all .js files under pagesDir and return their URL routes.
 *
 *   pages/index.js          -> /
 *   pages/about.js          -> /about
 *   pages/blog/index.js     -> /blog
 *   pages/blog/[slug].js    -> /blog/:slug
 *
 * @param {string} pagesDir
 * @returns {string[]}
 */
export function getRoutes(pagesDir) {
  const baseDir = path.resolve(pagesDir);

  const routes = walk(baseDir, baseDir).map((file) => {
    // Normalise separators so results are identical on every OS.
    const segments = file.split(path.sep);

    // Drop the .js extension from the last segment.
    const last = segments.pop();
    const name = last.slice(0, -".js".length);

    // index.js maps to the containing folder itself.
    if (name !== "index") segments.push(name);

    const route = segments.map(convertSegment).join("/");
    return "/" + route;
  });

  return routes.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}
