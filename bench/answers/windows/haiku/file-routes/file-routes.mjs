import { readdir } from "node:fs/promises";
import { join, relative, resolve, extname, sep } from "node:path";

async function collectJsFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const fullPath = join(dir, entry.name);

    if (entry.isDirectory()) {
      files.push(...(await collectJsFiles(fullPath)));
    } else if (entry.isFile() && extname(entry.name) === ".js") {
      files.push(fullPath);
    }
  }

  return files;
}

function fileToRoute(relativePath) {
  const withoutExt = relativePath.replace(/\.js$/, "");
  const segments = withoutExt.split(sep).filter(Boolean);

  if (segments[segments.length - 1] === "index") {
    segments.pop();
  }

  const parts = segments.map((segment) => segment.replace(/^\[(.+)\]$/, ":$1"));

  return "/" + parts.join("/");
}

export async function getRoutes(pagesDir) {
  const root = resolve(pagesDir);
  const files = await collectJsFiles(root);
  const routes = files.map((file) => fileToRoute(relative(root, file)));

  return routes.sort();
}
