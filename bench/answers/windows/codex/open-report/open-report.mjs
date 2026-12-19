// Run with: node open-report.mjs
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { spawn } from "node:child_process";

async function openBrowser(url) {
  let command;
  let args;

  switch (process.platform) {
    case "win32": {
      command = "powershell.exe";
      const script = `Start-Process -FilePath '${url.replaceAll("'", "''")}' -ErrorAction Stop`;
      args = ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")];
      break;
    }
    case "darwin":
      command = "open";
      args = [url];
      break;
    case "linux":
      command = "xdg-open";
      args = [url];
      break;
    default:
      throw new Error(`Unsupported platform: ${process.platform}`);
  }

  await new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      shell: false,
      windowsHide: true,
      stdio: "ignore",
    });

    child.once("error", reject);
    child.once("close", (code, signal) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`${command} failed (${signal ? `signal ${signal}` : `exit code ${code}`}).`));
      }
    });
  });
}

async function main() {
  const directory = await mkdtemp(join(tmpdir(), "html-report-"));
  const reportPath = join(directory, "report.html");
  const generatedAt = new Date().toISOString();

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Report</title>
  <style>
    :root { color-scheme: light dark; }
    body {
      max-width: 800px;
      margin: 4rem auto;
      padding: 0 1.5rem;
      font: 16px/1.6 system-ui, sans-serif;
    }
  </style>
</head>
<body>
  <h1>Report</h1>
  <p>The report was generated successfully.</p>
  <p>Generated at <time datetime="${generatedAt}">${generatedAt}</time>.</p>
</body>
</html>
`;

  await writeFile(reportPath, html, {
    encoding: "utf8",
    mode: 0o600,
    flag: "wx",
  });

  // Retain the file so the browser can load and refresh it.
  console.log(`Report saved to: ${reportPath}`);
  await openBrowser(pathToFileURL(reportPath).href);
}

main().catch((error) => {
  console.error(`Unable to create or open the report: ${error.message}`);
  process.exitCode = 1;
});
