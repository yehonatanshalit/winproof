import { readdir } from "node:fs/promises";
import path from "node:path";

/**
 * Returns the URL routes for every .js file under pagesDir.
 *   pages/blog/[slug].js -> /blog/:slug
 *   pages/blog/index.js  -> /blog
 *   pages/index.js       -> /
 *
 * @param {string} pagesDir
 * @returns {Promise<string[]>} sorted list of routes
 */
export async function getRoutes(pagesDir) {
  const root = path.resolve(pagesDir);
  const files = await collectJsFiles(root);
  const routes = files.map((file) => toRoute(root, file));
  return routes.sort();
}

async function collectJsFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const found = [];

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      found.push(...(await collectJsFiles(fullPath)));
    } else if (entry.isFile() && entry.name.endsWith(".js")) {
      found.push(fullPath);
    }
  }

  return found;
}

function toRoute(root, file) {
  // Normalize to forward slashes so output is identical on Windows and Linux.
  const relative = path.relative(root, file).split(path.sep).join("/");

  // Drop the ".js" extension and split into path segments.
  const segments = relative.slice(0, -".js".length).split("/");

  // A trailing "index" maps to its containing folder.
  if (segments[segments.length - 1] === "index") {
    segments.pop();
  }

  const parts = segments.filter((segment) => segment.length > 0).map((segment) => segment.replace(/^\[(.+)\]$/, ":$1"));

  return "/" + parts.join("/");
}
