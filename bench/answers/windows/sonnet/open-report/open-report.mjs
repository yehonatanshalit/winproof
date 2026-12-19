#!/usr/bin/env node
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";

const escapeHtml = (value) =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

function buildReport() {
  const generated = new Date();
  const rows = [
    ["Node.js version", process.version],
    ["Platform", `${process.platform} (${process.arch})`],
    ["Working directory", process.cwd()],
    ["Process ID", process.pid],
    ["Generated at", generated.toISOString()],
  ];

  const tableRows = rows
    .map(([key, value]) => `      <tr><th scope="row">${escapeHtml(key)}</th><td>${escapeHtml(value)}</td></tr>`)
    .join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Report</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 2rem auto; max-width: 48rem; padding: 0 1rem; color: #222; }
    h1 { border-bottom: 2px solid #ddd; padding-bottom: .5rem; }
    table { border-collapse: collapse; width: 100%; }
    th, td { text-align: left; padding: .5rem .75rem; border-bottom: 1px solid #eee; }
    th { width: 12rem; color: #555; }
  </style>
</head>
<body>
  <h1>Report</h1>
  <table>
    <tbody>
${tableRows}
    </tbody>
  </table>
</body>
</html>
`;
}

function openInBrowser(filePath) {
  let command;
  let args;

  switch (process.platform) {
    case "win32":
      // The empty string is the window title argument required by "start".
      command = "cmd";
      args = ["/c", "start", '""', filePath];
      break;
    case "darwin":
      command = "open";
      args = [filePath];
      break;
    default:
      command = "xdg-open";
      args = [filePath];
  }

  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: "ignore",
      detached: true,
      windowsVerbatimArguments: process.platform === "win32",
    });
    child.once("error", reject);
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}

async function main() {
  const dir = await mkdtemp(join(tmpdir(), "report-"));
  const filePath = join(dir, "report.html");

  await writeFile(filePath, buildReport(), "utf8");
  console.log(`Report written to ${filePath}`);

  try {
    await openInBrowser(filePath);
  } catch (err) {
    console.error(`Could not open the browser automatically: ${err.message}`);
    console.error(`Open this URL manually: ${pathToFileURL(filePath).href}`);
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
