// check-tools.mjs — Node.js 22
import { spawnSync } from "node:child_process";

const isWindows = process.platform === "win32";
const tools = ["git", "docker", "pnpm"];

function run(command, args) {
  return spawnSync(command, args, {
    encoding: "utf8",
    windowsHide: true,
    timeout: 10_000,
  });
}

for (const tool of tools) {
  const lookup = isWindows ? run("where.exe", [tool]) : run("/bin/sh", ["-c", `command -v ${tool}`]);

  const location = lookup.stdout?.trim().split(/\r?\n/)[0];

  if (lookup.error || lookup.status !== 0 || !location) {
    console.log(`${tool}: missing`);
    process.exitCode = 1;
    continue;
  }

  // Windows package managers commonly use .cmd launchers.
  const result = isWindows
    ? run(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", `${tool} --version`])
    : run(location, ["--version"]);

  const output = (result.stdout?.trim() || result.stderr?.trim() || "").replace(/\r?\n/g, " | ");

  const version =
    !result.error && result.status === 0 && output
      ? output
      : `unavailable (${result.error?.message || output || `exit ${result.status}`})`;

  console.log(`${tool}:`);
  console.log(`  Version: ${version}`);
  console.log(`  Location: ${location}`);

  if (result.error || result.status !== 0 || !output) {
    process.exitCode = 1;
  }
}
