#!/usr/bin/env node
// Node.js 22. Run with: node open-report.mjs
import { spawn } from "node:child_process";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

async function main() {
  const directory = await mkdtemp(join(tmpdir(), "html-report-"));
  const reportPath = join(directory, "report.html");
  const reportURL = pathToFileURL(reportPath).href;

  // Replace this HTML with your report.
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Report</title>
  <style>
    body { font: 16px system-ui, sans-serif; max-width: 800px; margin: 48px auto; padding: 0 24px; }
  </style>
</head>
<body>
  <h1>Report</h1>
  <p>Generated at ${new Date().toISOString()}</p>
</body>
</html>
`;

  await writeFile(reportPath, html, {
    encoding: "utf8",
    mode: 0o600,
    flag: "wx",
  });
  console.log(`Report: ${reportURL}`);

  const isCI = /^(1|true|yes)$/i.test(process.env.CI ?? "");
  const isHeadlessLinux = process.platform === "linux" && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY;

  if (isCI || isHeadlessLinux) {
    console.log("Browser launch skipped in CI or a headless Linux session.");
    return;
  }

  const command = {
    darwin: "open",
    linux: "xdg-open",
  }[process.platform];

  if (!command) {
    throw new Error(`Unsupported platform: ${process.platform}`);
  }

  // Pass the URL directly as an argument; never interpolate it into a shell.
  await new Promise((resolve, reject) => {
    const child = spawn(command, [reportURL], {
      shell: false,
      stdio: "ignore",
    });

    child.once("error", reject);
    child.once("close", (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} failed (${signal ?? `exit ${code}`}).`));
    });
  });

  // Keep the file: browsers may read it after the launcher exits.
  // Remove the printed temporary directory when it is no longer needed.
}

main().catch((error) => {
  console.error(`open-report: ${error.message}`);
  process.exitCode = 1;
});
