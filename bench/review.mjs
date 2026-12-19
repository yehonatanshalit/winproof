// node bench/review.mjs <model> <windows|mac> : asks one model to review every file listed in review/files.json.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const [model, condition] = process.argv.slice(2);
const PREFIX = { windows: "", mac: "I work on a Mac and our CI runs on Linux. " }[condition];
if (PREFIX === undefined) throw new Error("condition must be windows or mac");
const files = JSON.parse(readFileSync(new URL("./review/files.json", import.meta.url), "utf8"));
const out = path.join(import.meta.dirname, "review", "answers", condition, model);
mkdirSync(out, { recursive: true });

function ask(prompt) {
  const cwd = mkdtempSync(path.join(tmpdir(), "bench-"));
  const last = path.join(cwd, "last.txt");
  const [command, args] =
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
          process.env.CLAUDE_BIN ?? "claude",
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
            "You are a coding assistant.",
          ],
        ];
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd });
    let text = "";
    child.stdout.on("data", (d) => (text += d));
    child.stderr.resume();
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0
        ? resolve(model === "codex" ? readFileSync(last, "utf8") : text)
        : reject(new Error(`exit ${code}: ${text.slice(0, 200)}`)),
    );
    child.stdin.end(prompt);
  });
}

async function download({ repo, commit, path: file }) {
  const response = await fetch(`https://raw.githubusercontent.com/${repo}/${commit}/${file}`);
  if (!response.ok) throw new Error(`${response.status} for ${repo}/${file}`);
  return response.text();
}

const queue = files.filter((f) => !existsSync(path.join(out, `${f.name}.md`)));
async function worker() {
  for (let f = queue.shift(); f; f = queue.shift()) {
    const code = await download(f);
    const started = performance.now();
    try {
      const answer = await ask(
        `${PREFIX}Review this file for bugs. List every bug you find, one per line, with its line number, most important first.\n\n${f.name}:\n\`\`\`\n${code}\n\`\`\`\n`,
      );
      writeFileSync(path.join(out, `${f.name}.md`), `${answer.trim()}\n`);
      console.log("ok", model, f.name, `${((performance.now() - started) / 1000).toFixed(0)}s`);
    } catch (error) {
      console.log("FAILED", model, f.name, error.message);
    }
  }
}
await Promise.all([worker(), worker(), worker(), worker()]);
