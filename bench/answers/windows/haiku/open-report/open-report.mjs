#!/usr/bin/env node
// open-report.mjs
// Writes an HTML report to a temporary file and opens it in the default browser.
// Usage: node open-report.mjs [title] [body text]

import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir, platform } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function buildHtml({ title, body }) {
  const generatedAt = new Date().toISOString();
  const safeTitle = escapeHtml(title);
  const safeBody = escapeHtml(body).replace(/\r?\n/g, "<br>\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${safeTitle}</title>
  <style>
    body {
      font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      margin: 2rem auto;
      max-width: 800px;
      padding: 0 1rem;
      color: #222;
      line-height: 1.5;
    }
    h1 { border-bottom: 2px solid #ddd; padding-bottom: 0.5rem; }
    .meta { color: #666; font-size: 0.9rem; margin-bottom: 1.5rem; }
    .content { white-space: normal; }
  </style>
</head>
<body>
  <h1>${safeTitle}</h1>
  <div class="meta">Generated: ${escapeHtml(generatedAt)}</div>
  <div class="content">${safeBody}</div>
</body>
</html>
`;
}

function openInDefaultBrowser(filePath) {
  return new Promise((resolve, reject) => {
    let command;
    let args;

    switch (platform()) {
      case "win32":
        // rundll32 avoids shell parsing, so paths with spaces or special characters are safe.
        command = "rundll32";
        args = ["url.dll,FileProtocolHandler", filePath];
        break;
      case "darwin":
        command = "open";
        args = [filePath];
        break;
      default:
        command = "xdg-open";
        args = [filePath];
        break;
    }

    const child = spawn(command, args, {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });

    child.once("error", reject);
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}

async function main() {
  const title = process.argv[2] ?? "Report";
  const body = process.argv[3] ?? "No content provided.";

  const dir = await mkdtemp(join(tmpdir(), "open-report-"));
  const filePath = join(dir, "report.html");

  await writeFile(filePath, buildHtml({ title, body }), "utf8");
  console.log(`Report written to: ${filePath}`);

  await openInDefaultBrowser(filePath);
  console.log("Opened in default browser.");
}

main().catch((err) => {
  console.error(`Failed: ${err.message}`);
  process.exitCode = 1;
});
