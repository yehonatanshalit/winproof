#!/usr/bin/env node
// open-report.mjs — writes an HTML report to a temp file and opens it in the default browser.
// Works on macOS (open), Linux (xdg-open) and Windows (start). Requires Node.js 22+.

import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";

const escapeHtml = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

function buildReport() {
  const rows = [
    ["Generated at", new Date().toISOString()],
    ["Node.js", process.version],
    ["Platform", `${process.platform} (${process.arch})`],
    ["Working directory", process.cwd()],
    ["CI", process.env.CI ? "yes" : "no"],
  ];

  const body = rows.map(([k, v]) => `<tr><th>${escapeHtml(k)}</th><td>${escapeHtml(v)}</td></tr>`).join("\n        ");

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Report</title>
    <style>
      body { font-family: system-ui, sans-serif; margin: 2rem; color: #222; }
      table { border-collapse: collapse; }
      th, td { text-align: left; padding: .4rem .8rem; border-bottom: 1px solid #ddd; }
      th { color: #555; font-weight: 600; }
    </style>
  </head>
  <body>
    <h1>Report</h1>
    <table>
        ${body}
    </table>
  </body>
</html>
`;
}

function openCommand(target) {
  switch (process.platform) {
    case "darwin":
      return ["open", [target]];
    case "win32":
      // The empty string is the window title argument expected by `start`.
      return ["cmd", ["/c", "start", '""', target]];
    default:
      return ["xdg-open", [target]];
  }
}

function openInBrowser(target) {
  const [cmd, args] = openCommand(target);
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: "ignore", detached: true });
    child.once("error", reject);
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}

async function main() {
  const dir = await mkdtemp(join(tmpdir(), "report-"));
  const file = join(dir, "report.html");
  await writeFile(file, buildReport(), "utf8");

  console.log(`Report written to ${file}`);

  // On CI (typically headless Linux) there is no browser to open.
  if (process.env.CI) {
    console.log("CI environment detected; not opening a browser.");
    return;
  }

  try {
    await openInBrowser(file);
  } catch (err) {
    console.warn(`Could not open a browser (${err.message}).`);
    console.warn(`Open it manually: ${pathToFileURL(file).href}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
