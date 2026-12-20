// Decides in a few milliseconds whether the written file can have a problem at all, and only then
// starts winproof. Exit code 2 with a message on stderr is what Claude gets to see.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const COMMAND = process.env.WINPROOF_COMMAND ?? "npx --yes winproof@0.3.1 hook";
const FILES = /(?:\.(?:[cm]?[jt]s|[jt]sx)|[\\/]package\.json)$/;
const SUSPECTS =
  /child_process|cross-spawn|powershell|pwsh|\bimport\s*\(|import\.meta\.url|\.pathname|\bHOME\b|\bPATH\b|\/dev\/null|["'`]\/tmp|toISOString|\.sock|process\.kill|process\.[gs]et\w*[ug]|split\(["'`]\/|["'`](?:\.\.)?\/["'`]|startsWith\(|symlink|glob|(?:from|import|require)\s*\(?\s*\\?["'`]\$\{|"scripts"/;

try {
  const event = readFileSync(0, "utf8");
  const { cwd = ".", tool_input: tool = {} } = JSON.parse(event);
  if (typeof tool.file_path === "string" && FILES.test(tool.file_path)) {
    const code = readFileSync(path.resolve(cwd, tool.file_path), "utf8");
    if (SUSPECTS.test(code)) {
      // The command is fixed and the event goes in through stdin, so a shell is safe here, and npx needs one.
      const check = spawnSync(COMMAND, { input: event, encoding: "utf8", shell: true, timeout: 110_000 });
      if (check.status === 2 && check.stderr.includes("winproof:")) {
        process.stderr.write(check.stderr.slice(check.stderr.indexOf("winproof:")));
        process.exitCode = 2;
      }
    }
  }
} catch {
  // Never get in the way of the session because of the check itself.
}
