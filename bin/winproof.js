#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { text } from "node:stream/consumers";
import { parseArgs } from "node:util";

const HELP = `winproof: find Node.js code that silently breaks on Windows.

Usage: winproof [options] [paths...]
       winproof run <command>
       winproof hook

Scans the given files or folders (default: the current folder), and the scripts
in package.json. In a git repository, files that git ignores are skipped.

Options:
  --fix           Rewrite the problems that have a safe automatic fix
  --since <ref>   Only report lines changed since the branch left <ref>
  --users-only    Leave out your own scripts and settings: only what people who use the
                  project run is reported, and decides the exit code
  --tests         Also show problems in tests, fixtures and benchmarks
  --json          Print the results as JSON
  -h, --help      Show this help
  -v, --version

winproof run starts a command, such as "winproof run npm test", on any system, and
reports what its Node processes do that would fail on Windows, while it runs.

winproof hook reads a Claude Code PostToolUse event from stdin and checks the
file that was just written.

Exit code: 0 when nothing is found, 1 when problems are found, 2 on error.
In hook mode 2 means that problems were found.
`;

try {
  process.exitCode = await main();
} catch (error) {
  process.stderr.write(`winproof: ${error.message}\n`);
  process.exitCode = 2;
}

async function main() {
  // Everything after "run" belongs to the other command.
  if (process.argv[2] === "run") return runCommand(process.argv.slice(3));
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      fix: { type: "boolean", default: false },
      since: { type: "string" },
      tests: { type: "boolean", default: false },
      "users-only": { type: "boolean", default: false },
      json: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
      version: { type: "boolean", short: "v", default: false },
    },
  });
  if (values.help) {
    process.stdout.write(HELP);
    return 0;
  }
  if (values.version) {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
    process.stdout.write(`${pkg.version}\n`);
    return 0;
  }
  if (positionals[0] === "hook" && positionals.length === 1) return hook();

  const { scan } = await import("../src/scan.js");
  const result = await scan(positionals.length > 0 ? positionals : ["."], {
    ...values,
    usersOnly: values["users-only"],
  });
  if (values.json) {
    const out = result.findings.map(({ path: _, ...finding }) => finding);
    process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
  } else {
    report(result);
    if (process.env.GITHUB_ACTIONS === "true") annotate(result.findings);
  }
  return result.findings.length > 0 ? 1 : 0;
}

/** Watches a command while it runs. The exit code is the command's own, or 1 when only problems were found. */
async function runCommand(command) {
  if (command[0] === "--") command = command.slice(1);
  if (command.length === 0) throw new Error("run needs a command, for example: winproof run npm test");
  const { run } = await import("../src/run.js");
  // stderr, so that the output of the command stays as it is.
  const { findings, handled, code } = await run(command, (f) => {
    process.stderr.write(`\nwinproof: ${f.file}:${f.line} would fail on Windows\n  ${f.message}\n\n`);
  });
  const count = findings.length;
  process.stderr.write(
    count === 0
      ? "\nwinproof: saw no call that fails on Windows. Code that did not run was not checked.\n"
      : `\nwinproof: ${count} ${count === 1 ? "call" : "calls"} in this run would fail on Windows:\n${findings.map((f) => `  ${f.file}:${f.line}  ${f.message.split(". ")[0]}\n`).join("")}`,
  );
  if (handled > 0)
    process.stderr.write(
      `winproof: ${handled} more ${handled === 1 ? "is" : "are"} in code that has its own way for Windows.\n`,
    );
  if (process.env.GITHUB_ACTIONS === "true") annotate(findings.map((f) => ({ ...f, rule: f.kind })));
  return code || (count > 0 ? 1 : 0);
}

/** A failure of the check itself must never get in the agent's way, so it exits 0. */
async function hook() {
  try {
    const { checkWrittenFile } = await import("../src/hook.js");
    const message = await checkWrittenFile(JSON.parse(await text(process.stdin)));
    if (message === null) return 0;
    process.stderr.write(`${message}\n`);
    return 2;
  } catch (error) {
    process.stdout.write(`winproof: not checked: ${error.message}\n`);
    return 0;
  }
}

function report({ findings, hidden, own, scanned, unparsed, fixed }) {
  const out = process.stdout;
  const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  // The names in git are checked in a repository of any language, so there can be findings without any code.
  if (scanned === 0 && findings.length === 0) {
    out.write("winproof: no JavaScript or TypeScript files to check, and no file names that break on Windows.\n");
    return;
  }
  const isTerminal = out.isTTY && !process.env.NO_COLOR;
  const bold = (text) => (isTerminal ? `\x1b[1m${text}\x1b[22m` : text);
  const dim = (text) => (isTerminal ? `\x1b[2m${text}\x1b[22m` : text);
  const sections = [
    ["Security", findings.filter((f) => f.security && !f.developer)],
    ["Code that users run", findings.filter((f) => !f.security && !f.developer)],
    ["Your own scripts and settings", findings.filter((f) => f.developer)],
  ].filter(([, list]) => list.length > 0);
  // Each problem is explained where it comes up first. After that the line of code says enough.
  const explained = new Set();
  // Rules about commands have one message for many commands: "Windows has no 'rm' command", "no 'cp' command".
  const kindOf = (f) =>
    /^no-posix-(?:npm-script|shell-command)$/.test(f.rule) ? f.message : `${f.rule} ${f.messageId}`;
  for (const [title, list] of sections) {
    out.write(`\n${bold(`${title} (${list.length})`)}\n`);
    const byFile = new Map();
    for (const f of list) byFile.set(f.file, [...(byFile.get(f.file) ?? []), f]);
    for (const [file, inFile] of byFile) {
      out.write(`\n${file}\n`);
      for (const f of inFile) {
        out.write(`  ${f.line}:${f.column}  ${f.rule}${f.fixable ? " (fixable)" : ""}\n`);
        if (f.code) out.write(`    ${dim(f.code)}\n`);
        if (!explained.has(kindOf(f)) || f.code === null) out.write(`    ${f.message}\n`);
        explained.add(kindOf(f));
      }
    }
  }
  const fixable = findings.filter((f) => f.fixable).length;
  out.write("\n");
  if (fixed > 0) out.write(`Fixed ${count(fixed, "file")}.\n`);
  if (findings.length === 0) {
    out.write(`No Windows problems found in ${count(scanned, "file")}.\n`);
  } else {
    out.write(`${count(findings.length, "problem")} in ${count(new Set(findings.map((f) => f.file)).size, "file")}`);
    out.write(fixable > 0 ? `, ${fixable} fixable with --fix.\n` : ".\n");
  }
  if (own > 0) out.write(`${own} more in your own scripts and settings: show without --users-only.\n`);
  if (hidden > 0) out.write(`${hidden} more in tests, fixtures or benchmarks: show with --tests.\n`);
  if (unparsed > 0) out.write(`Skipped ${count(unparsed, "file")} that could not be parsed.\n`);
}

/** Shows each problem on its line in a pull request. */
function annotate(findings) {
  const data = (s) => s.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
  const property = (s) => data(s).replace(/:/g, "%3A").replace(/,/g, "%2C");
  for (const f of findings) {
    process.stdout.write(
      `::error file=${property(f.file)},line=${f.line},col=${f.column},title=${property(`winproof: ${f.rule}`)}::${data(f.message)}\n`,
    );
  }
}
