#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { ESLint } from "eslint";
import tsParser from "@typescript-eslint/parser";
import plugin from "../src/index.js";

const EXTENSIONS = /\.(?:[cm]?[jt]s|[jt]sx)$/;
const IGNORED = [
  "**/node_modules/**",
  "**/.git/**",
  "**/dist/**",
  "**/coverage/**",
  "**/.next/**",
  "**/.nuxt/**",
  "**/.output/**",
  "**/.turbo/**",
  "**/*.min.js",
  "**/*.d.ts",
  // Vendored and bundled third-party code: not yours to fix.
  "**/vendor/**",
  "**/vendored/**",
  "**/compiled/**",
];

const HELP = `winproof: find Node.js code that silently breaks on Windows.

Usage: winproof [options] [paths...]

Scans the given files or folders (default: the current folder). In a git
repository only tracked files are scanned.

Options:
  --fix        Rewrite the problems that have a safe automatic fix
  --json       Print the results as JSON
  -h, --help   Show this help
  -v, --version

Exit code: 0 when nothing is found, 1 when problems are found, 2 on error.
`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    fix: { type: "boolean", default: false },
    json: { type: "boolean", default: false },
    help: { type: "boolean", short: "h", default: false },
    version: { type: "boolean", short: "v", default: false },
  },
});

if (values.help) {
  process.stdout.write(HELP);
  process.exit(0);
}
if (values.version) {
  process.stdout.write(`${plugin.meta.version}\n`);
  process.exit(0);
}

try {
  process.exitCode = await main(positionals.length > 0 ? positionals : ["."], values);
} catch (error) {
  process.stderr.write(`winproof: ${error.message}\n`);
  process.exitCode = 2;
}

async function main(targets, { fix, json }) {
  const files = targets.flatMap((target) => collectFiles(path.resolve(target)));
  if (files.length === 0) {
    if (!json) process.stdout.write("winproof: no JavaScript or TypeScript files found.\n");
    else process.stdout.write("[]\n");
    return 0;
  }

  // Parse everything as ES modules first; files that only parse as CommonJS get a second pass.
  let results = await lint(files, "module", fix);
  const retry = results.filter(isParseFailure).map((r) => r.filePath);
  if (retry.length > 0) {
    const again = await lint(retry, "commonjs", fix);
    const byPath = new Map(again.map((r) => [r.filePath, r]));
    results = results.map((r) => byPath.get(r.filePath) ?? r);
  }
  if (fix) await ESLint.outputFixes(results);

  const unparsed = results.filter(isParseFailure);
  const findings = results
    .filter((r) => !isParseFailure(r))
    .flatMap((r) =>
      r.messages.filter((m) => m.ruleId?.startsWith("winproof/")).map((m) => ({ file: r.filePath, ...m })),
    );

  if (json) {
    const out = findings.map((f) => ({
      file: path.relative(process.cwd(), f.file).split(path.sep).join("/"),
      line: f.line,
      column: f.column,
      rule: f.ruleId.replace(/^winproof\//, ""),
      message: f.message,
      fixable: Boolean(f.fix),
    }));
    process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
  } else {
    report(findings, unparsed, files.length, fix ? results.filter((r) => r.output !== undefined).length : 0);
  }
  return findings.length > 0 ? 1 : 0;
}

async function lint(files, sourceType, fix) {
  const eslint = new ESLint({
    overrideConfigFile: true,
    fix,
    errorOnUnmatchedPattern: false,
    overrideConfig: [
      { ignores: IGNORED },
      {
        files: ["**/*.{js,mjs,cjs,jsx}"],
        languageOptions: {
          ecmaVersion: "latest",
          sourceType,
          parserOptions: { ecmaFeatures: { jsx: true } },
        },
      },
      {
        files: ["**/*.{ts,mts,cts}"],
        languageOptions: { parser: tsParser, sourceType },
      },
      {
        files: ["**/*.tsx"],
        languageOptions: { parser: tsParser, parserOptions: { ecmaFeatures: { jsx: true } } },
      },
      {
        files: ["**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx}"],
        plugins: { winproof: plugin },
        rules: plugin.configs.recommended.rules,
        linterOptions: { reportUnusedDisableDirectives: "off" },
      },
    ],
  });
  return eslint.lintFiles(files);
}

function isParseFailure(result) {
  return result.messages.some((m) => m.fatal);
}

/** Tracked files in a git work tree, or every matching file below the folder. */
function collectFiles(target) {
  if (!existsSync(target)) throw new Error(`no such file or folder: ${target}`);
  if (statSync(target).isFile()) return EXTENSIONS.test(target) ? [target] : [];
  try {
    const out = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
      cwd: target,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      maxBuffer: 256 * 1024 * 1024,
    });
    const tracked = out
      .split("\0")
      .filter((f) => EXTENSIONS.test(f) && !f.endsWith(".d.ts") && !/(^|\/)node_modules\//.test(f))
      .map((f) => path.join(target, f))
      .filter((f) => existsSync(f));
    // A folder git ignores (or an empty one) is still scanned when asked for by name.
    return tracked.length > 0 ? tracked.filter((f) => !isGenerated(f)) : [target];
  } catch {
    return [target];
  }
}

/** Minified or bundled output: a few very long lines. */
function isGenerated(file) {
  if (/[\\/](vendor|vendored|compiled|dist)[\\/]/.test(file)) return true;
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return false;
  }
  if (text.length < 5000) return false;
  const lines = text.split("\n").length;
  return text.length / lines > 300;
}

function report(findings, unparsed, scanned, fixedFiles) {
  const out = process.stdout;
  const byFile = new Map();
  for (const f of findings) byFile.set(f.file, [...(byFile.get(f.file) ?? []), f]);
  for (const [file, list] of byFile) {
    out.write(`\n${path.relative(process.cwd(), file) || file}\n`);
    for (const f of list) {
      const rule = f.ruleId.replace(/^winproof\//, "");
      out.write(`  ${f.line}:${f.column}  ${rule}${f.fix ? " (fixable)" : ""}\n    ${f.message}\n`);
    }
  }
  const fixable = findings.filter((f) => f.fix).length;
  out.write("\n");
  if (fixedFiles > 0) out.write(`Fixed ${fixedFiles} file${fixedFiles === 1 ? "" : "s"}.\n`);
  if (findings.length === 0) {
    out.write(`No Windows problems found in ${scanned} file${scanned === 1 ? "" : "s"}.\n`);
  } else {
    out.write(
      `${findings.length} problem${findings.length === 1 ? "" : "s"} in ${byFile.size} file${byFile.size === 1 ? "" : "s"}`,
    );
    out.write(fixable > 0 ? `, ${fixable} fixable with --fix.\n` : ".\n");
  }
  if (unparsed.length > 0) {
    out.write(`Skipped ${unparsed.length} file${unparsed.length === 1 ? "" : "s"} that could not be parsed.\n`);
  }
}
