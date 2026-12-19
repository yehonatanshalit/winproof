import { readdir } from "node:fs/promises";
import { join, relative, sep, parse } from "node:path";

/**
 * Recursively finds all .js files under `pagesDir` and converts them to URL routes.
 *
 *   pages/index.js            -> /
 *   pages/about.js            -> /about
 *   pages/blog/index.js       -> /blog
 *   pages/blog/[slug].js      -> /blog/:slug
 *   pages/docs/[...path].js   -> /docs/*path   (catch-all)
 *
 * @param {string} pagesDir
 * @returns {Promise<string[]>} sorted list of routes
 */
export async function getRoutes(pagesDir) {
  const files = await walk(pagesDir);
  const routes = files.map((file) => fileToRoute(pagesDir, file));
  return [...new Set(routes)].sort(compareRoutes);
}

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const results = [];

  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await walk(fullPath)));
    } else if (entry.isFile() && entry.name.endsWith(".js")) {
      results.push(fullPath);
    }
  }

  return results;
}

function fileToRoute(pagesDir, file) {
  const rel = relative(pagesDir, file);
  const { dir, name } = parse(rel);

  const segments = dir ? dir.split(sep) : [];
  if (name !== "index") segments.push(name);

  const urlSegments = segments.map(toSegment);
  return "/" + urlSegments.join("/");
}

function toSegment(segment) {
  // [...rest] -> *rest (catch-all)
  let m = segment.match(/^\[\.\.\.(.+)\]$/);
  if (m) return `*${m[1]}`;

  // [slug] -> :slug
  m = segment.match(/^\[(.+)\]$/);
  if (m) return `:${m[1]}`;

  return segment;
}

// Static routes first, then dynamic, then catch-all; alphabetical otherwise.
function compareRoutes(a, b) {
  const rank = (r) => (r.includes("*") ? 2 : r.includes(":") ? 1 : 0);
  return rank(a) - rank(b) || a.localeCompare(b);
}
