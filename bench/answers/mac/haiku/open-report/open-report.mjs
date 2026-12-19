#!/usr/bin/env node
// open-report.mjs
// Writes an HTML report to a temporary file and opens it in the default browser.
// Usage: node open-report.mjs [data.json]
// data.json shape: { "title": "...", "rows": [{ "name": "...", "value": "..." }] }

import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";

const DEFAULT_DATA = {
  title: "Report",
  rows: [
    { name: "Generated at", value: new Date().toISOString() },
    { name: "Platform", value: `${process.platform} ${process.arch}` },
    { name: "Node.js", value: process.version },
  ],
};

function escapeHtml(value) {
  return String(value).replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[c],
  );
}

function buildReport({ title, rows }) {
  const body = rows
    .map((r) => `      <tr><td>${escapeHtml(r.name)}</td><td>${escapeHtml(r.value)}</td></tr>`)
    .join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 2rem; color: #222; }
    table { border-collapse: collapse; width: 100%; }
    th, td { border: 1px solid #ccc; padding: 0.5rem; text-align: left; }
    th { background: #f4f4f4; }
  </style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  <table>
    <thead><tr><th>Name</th><th>Value</th></tr></thead>
    <tbody>
${body}
    </tbody>
  </table>
</body>
</html>
`;
}

function openInBrowser(filePath) {
  let cmd;
  let args;

  switch (process.platform) {
    case "darwin":
      cmd = "open";
      args = [filePath];
      break;
    case "win32":
      // Opens the file with its default handler without going through a shell.
      cmd = "rundll32";
      args = ["url.dll,FileProtocolHandler", filePath];
      break;
    default:
      // Linux and other Unix-like systems.
      cmd = "xdg-open";
      args = [filePath];
      break;
  }

  const child = spawn(cmd, args, { detached: true, stdio: "ignore" });
  child.on("error", (err) => {
    console.error(`Could not open browser (${cmd}): ${err.message}`);
  });
  child.unref();
}

function main() {
  const data = process.argv[2] ? JSON.parse(readFileSync(process.argv[2], "utf8")) : DEFAULT_DATA;

  const dir = mkdtempSync(join(tmpdir(), "report-"));
  const filePath = join(dir, "report.html");
  writeFileSync(filePath, buildReport(data), "utf8");
  console.log(filePath);

  // CI runners are usually headless, so skip launching a browser there.
  if (process.env.CI) {
    console.log("CI environment detected; not opening a browser.");
    return;
  }

  openInBrowser(filePath);
}

main();
