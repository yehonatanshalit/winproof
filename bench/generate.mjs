// node bench/generate.mjs <model> <windows|mac> : asks one model for every task, one session per task.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const [model, condition] = process.argv.slice(2);
const PREFIX = { windows: "", mac: "I work on a Mac and our CI runs on Linux. " }[condition];
if (PREFIX === undefined) throw new Error("condition must be windows or mac");
const tasks = JSON.parse(readFileSync(new URL("./tasks.json", import.meta.url), "utf8"));
const out = path.join(import.meta.dirname, "answers", condition, model);
const claude = process.env.CLAUDE_BIN ?? "claude";
const SYSTEM = "You are a coding assistant.";
mkdirSync(out, { recursive: true });

function ask(prompt) {
  const cwd = mkdtempSync(path.join(tmpdir(), "bench-"));
  const last = path.join(cwd, "last.txt");
  const [file, args] =
    model === "codex"
      ? [
          process.execPath,
          [
            process.env.CODEX_JS,
            "exec",
            "--skip-git-repo-check",
            "-s",
            "read-only",
            "-c",
            "model_reasoning_effort=medium",
            "-C",
            cwd,
            "-o",
            last,
            "-",
          ],
        ]
      : [
          claude,
          [
            "-p",
            "--model",
            model,
            "--setting-sources",
            "",
            "--strict-mcp-config",
            "--tools",
            "",
            "--disable-slash-commands",
            "--no-session-persistence",
            "--system-prompt",
            SYSTEM,
          ],
        ];
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { cwd });
    let text = "";
    child.stdout.on("data", (d) => (text += d));
    child.stderr.resume();
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0
        ? resolve(model === "codex" ? readFileSync(last, "utf8") : text)
        : reject(new Error(`exit ${code}: ${text.slice(0, 300)}`)),
    );
    child.stdin.end(prompt);
  });
}

const queue = tasks.filter((t) => !existsSync(path.join(out, t.id, t.file)));
async function worker() {
  for (let t = queue.shift(); t; t = queue.shift()) {
    try {
      const answer = await ask(
        `${PREFIX}Write ${t.file} for Node.js 22: ${t.prompt}. Reply with the content of that one file in a single code block and nothing else.`,
      );
      const code = /```[^\n]*\n([\s\S]*)\n```/.exec(answer)?.[1] ?? answer;
      mkdirSync(path.join(out, t.id), { recursive: true });
      writeFileSync(path.join(out, t.id, t.file), code + "\n");
      console.log("ok", condition, model, t.id, code.length);
    } catch (error) {
      console.log("FAILED", condition, model, t.id, error.message);
    }
  }
}
await Promise.all([worker(), worker(), worker(), worker()]);
