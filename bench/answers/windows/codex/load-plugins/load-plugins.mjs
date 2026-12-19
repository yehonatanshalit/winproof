import { readdir } from "node:fs/promises";
import { register } from "node:module";
import { resolve, join, basename, extname } from "node:path";
import { pathToFileURL } from "node:url";

const loaderURL = new URL(
  `data:text/javascript,${encodeURIComponent(`
    let pluginURLs;

    export function initialize({ urls }) {
      pluginURLs = new Set(urls);
    }

    export async function load(url, context, nextLoad) {
      if (pluginURLs.has(url)) {
        return nextLoad(url, { ...context, format: 'module' });
      }
      return nextLoad(url, context);
    }
  `)}`,
);

export async function loadPlugins(dir) {
  const directory = resolve(dir);
  const entries = await readdir(directory, { withFileTypes: true });
  const plugins = Object.create(null);
  const files = entries
    .filter((entry) => entry.isFile() && /\.(?:js|mjs)$/.test(entry.name))
    .map((entry) => entry.name)
    .sort();

  const names = new Set();
  const targets = files.map((file) => {
    const name = basename(file, extname(file));
    if (names.has(name)) {
      throw new Error(`Duplicate plugin name: ${name}`);
    }
    names.add(name);
    return { name, url: pathToFileURL(join(directory, file)).href };
  });

  if (targets.length === 0) return plugins;

  // Force these files to use ESM, even inside a CommonJS package.
  register(loaderURL, {
    parentURL: import.meta.url,
    data: { urls: targets.map((target) => target.url) },
  });

  for (const { name, url } of targets) {
    const module = await import(url);
    plugins[name] = module.default;
  }

  return plugins;
}
