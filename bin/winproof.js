#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { text } from "node:stream/consumers";
import { parseArgs } from "node:util";

const HELP = `winproof: find Node.js code that silently breaks on Windows.

Usage: winproof [options] [paths...]
       winproof hook

Scans the given files or folders (default: the current folder), and the scripts
in package.json. In a git repository, files that git ignores are skipped.

Options:
  --fix           Rewrite the problems that have a safe automatic fix
  --since <ref>   Only report lines changed since the branch left <ref>
  --tests         Also show problems in tests, fixtures and benchmarks
  --json          Print the results as JSON
  -h, --help      Show this help
  -v, --version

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
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      fix: { type: "boolean", default: false },
      since: { type: "string" },
      tests: { type: "boolean", default: false },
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
  const result = await scan(positionals.length > 0 ? positionals : ["."], values);
  if (values.json) {
    const out = result.findings.map(({ path: _, ...finding }) => finding);
    process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
  } else {
    report(result);
    if (process.env.GITHUB_ACTIONS === "true") annotate(result.findings);
  }
  return result.findings.length > 0 ? 1 : 0;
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

function report({ findings, hidden, scanned, unparsed, fixed }) {
  const out = process.stdout;
  const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  if (scanned === 0) {
    out.write("winproof: no JavaScript or TypeScript files to check.\n");
    return;
  }
  const byFile = new Map();
  for (const f of findings) byFile.set(f.file, [...(byFile.get(f.file) ?? []), f]);
  for (const [file, list] of byFile) {
    out.write(`\n${file}\n`);
    for (const f of list) {
      out.write(`  ${f.line}:${f.column}  ${f.rule}${f.fixable ? " (fixable)" : ""}\n    ${f.message}\n`);
    }
  }
  const fixable = findings.filter((f) => f.fixable).length;
  out.write("\n");
  if (fixed > 0) out.write(`Fixed ${count(fixed, "file")}.\n`);
  if (findings.length === 0) {
    out.write(`No Windows problems found in ${count(scanned, "file")}.\n`);
  } else {
    out.write(`${count(findings.length, "problem")} in ${count(byFile.size, "file")}`);
    out.write(fixable > 0 ? `, ${fixable} fixable with --fix.\n` : ".\n");
  }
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
