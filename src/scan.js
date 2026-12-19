import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import path from "node:path";
import { ESLint } from "eslint";
import plugin from "./index.js";
import { checkPackageScripts, RULE as SCRIPT_RULE, summarizeScripts } from "./package-scripts.js";

const SOURCE = /\.(?:[cm]?[jt]s|[jt]sx)$/;
const PACKAGE_JSON = /(?:^|[\\/])package\.json$/;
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

// Code that only the project's own developers run. Its problems are counted, and shown with --tests.
const TEST_CODE =
  /(?:^|\/)(?:tests?|__tests__|__mocks__|e2e|specs?|fixtures?|[\w-]+-tests?|integration|bench(?:marks?)?|evals)\/|[._-](?:test|vitest|spec|bench|e2e)\.[cm]?[jt]sx?$/i;

// sandbox/macos/args.ts, open.linux.js: named after the one system it is for.
const ONE_PLATFORM = /(?:^|[\\/.-])(?:linux|macos|darwin|posix|unix)(?:[\\/]|\.[cm]?[jt]sx?$)/i;

/**
 * Scans files and folders.
 *
 * @param {string[]} targets files or folders
 * @param {{ fix?: boolean, tests?: boolean, since?: string }} [options] `since` is a git ref: only
 *   problems on lines changed after the branch left it are returned.
 * @returns {Promise<{ findings: object[], hidden: number, scanned: number, unparsed: number, fixed: number }>}
 */
export async function scan(targets, { fix = false, tests = false, since } = {}) {
  const roots = targets.map((target) => path.resolve(target));
  const changed = since === undefined ? null : changedLines(since, roots[0]);

  // A test file that was named on the command line is wanted.
  const isHidden = (file) =>
    !tests &&
    !roots.includes(file) &&
    roots.every((root) => {
      const inside = toSlashes(path.relative(root, file));
      return inside.startsWith("../") || path.isAbsolute(inside) || TEST_CODE.test(inside);
    });
  const isWanted = (file, line) => !changed || Boolean(changed.get(normalize(file))?.(line));

  let all = [...new Set(roots.flatMap(collectFiles))];
  if (changed) all = all.filter((file) => statSync(file).isDirectory() || changed.has(normalize(file)));
  const manifests = all.flatMap((file) => {
    if (PACKAGE_JSON.test(file)) return [file];
    const inside = path.join(file, "package.json");
    return existsSync(inside) ? [inside] : [];
  });
  const files = all.filter((file) => !PACKAGE_JSON.test(file));

  // Parse everything as ES modules first; files that only parse as CommonJS get a second pass.
  let results = await lint(files, "module", fix, roots);
  const retry = results.filter(isParseFailure).map((r) => r.filePath);
  if (retry.length > 0) {
    const again = new Map((await lint(retry, "commonjs", fix, roots)).map((r) => [r.filePath, r]));
    results = results.map((r) => again.get(r.filePath) ?? r);
  }
  let fixed = 0;
  if (fix) {
    const write = results.filter((r) => r.output !== undefined && !isHidden(r.filePath));
    await ESLint.outputFixes(write);
    fixed = write.length;
  }

  const found = [];
  for (const result of results) {
    if (isParseFailure(result) || ONE_PLATFORM.test(path.relative(process.cwd(), result.filePath))) continue;
    for (const m of result.messages) {
      if (!m.ruleId?.startsWith("winproof/") || !isWanted(result.filePath, m.line)) continue;
      found.push(finding(result.filePath, m.ruleId.replace(/^winproof\//, ""), m, Boolean(m.fix)));
    }
  }
  for (const file of manifests) {
    const problems = checkPackageScripts(readFileSync(file, "utf8")).filter((p) => isWanted(file, p.line));
    if (problems.length > 0) found.push(finding(file, SCRIPT_RULE, summarizeScripts(problems), false));
  }
  const findings = found.filter((f) => !isHidden(f.path));
  return {
    findings,
    hidden: found.length - findings.length,
    scanned: all.length,
    unparsed: results.filter(isParseFailure).length,
    fixed,
  };
}

function finding(file, rule, { line, column, message }, fixable) {
  return { path: file, file: toSlashes(path.relative(process.cwd(), file)), line, column, rule, message, fixable };
}

/** ESLint skips files outside its working directory, so files elsewhere get a run of their own. */
async function lint(files, sourceType, fix, roots) {
  const groups = new Map();
  for (const file of files) {
    const folder = [process.cwd(), ...roots].find((dir) => isInside(dir, file)) ?? path.dirname(file);
    const cwd = folder === file && !statSync(file).isDirectory() ? path.dirname(file) : folder;
    groups.set(cwd, [...(groups.get(cwd) ?? []), file]);
  }
  const results = [];
  for (const [cwd, group] of groups) results.push(...(await lintIn(cwd, group, sourceType, fix)));
  return results;
}

async function lintIn(cwd, files, sourceType, fix) {
  // Loading the TypeScript parser takes most of the start-up time, so skip it for plain JavaScript files.
  const needsTypeScript = files.some((file) => /\.(?:[cm]?ts|tsx)$/.test(file) || !SOURCE.test(file));
  const tsParser = needsTypeScript ? (await import("@typescript-eslint/parser")).default : null;
  const eslint = new ESLint({
    cwd,
    overrideConfigFile: true,
    fix,
    errorOnUnmatchedPattern: false,
    overrideConfig: [
      { ignores: IGNORED },
      {
        files: ["**/*.{js,mjs,cjs,jsx}"],
        languageOptions: { ecmaVersion: "latest", sourceType, parserOptions: { ecmaFeatures: { jsx: true } } },
      },
      ...(tsParser
        ? [
            { files: ["**/*.{ts,mts,cts}"], languageOptions: { parser: tsParser, sourceType } },
            {
              files: ["**/*.tsx"],
              languageOptions: { parser: tsParser, parserOptions: { ecmaFeatures: { jsx: true } } },
            },
          ]
        : []),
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

function isInside(dir, file) {
  const inside = path.relative(dir, file);
  return !inside.startsWith("..") && !path.isAbsolute(inside);
}

function isParseFailure(result) {
  return result.messages.some((m) => m.fatal);
}

/** Tracked files in a git work tree, or the folder itself for ESLint to walk. */
function collectFiles(target) {
  if (!existsSync(target)) throw new Error(`no such file or folder: ${target}`);
  if (statSync(target).isFile()) return SOURCE.test(target) || PACKAGE_JSON.test(target) ? [target] : [];
  try {
    const tracked = git(["ls-files", "-z", "--cached", "--others", "--exclude-standard"], target)
      .split("\0")
      .filter((f) => (SOURCE.test(f) && !f.endsWith(".d.ts")) || PACKAGE_JSON.test(f))
      .filter((f) => !/(^|\/)node_modules\//.test(f))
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
  return text.length / text.split("\n").length > 300;
}

/** Map from file to a test for the lines added or changed since the branch left `ref`, untracked files included. */
function changedLines(ref, root) {
  const cwd = statSync(root).isDirectory() ? root : path.dirname(root);
  let top, diff;
  try {
    top = git(["rev-parse", "--show-toplevel"], cwd).trim();
    const base = git(["merge-base", ref, "HEAD"], cwd).trim();
    diff = git(["-c", "core.quotePath=off", "diff", "--unified=0", "--no-color", "--no-ext-diff", base], top);
  } catch {
    throw new Error(`cannot compare with '${ref}': is it a branch, tag or commit of this repository, and fetched?`);
  }
  const ranges = new Map();
  let current = null;
  for (const line of diff.split("\n")) {
    const file = /^\+\+\+ (?:b\/)?(.+?)\t?$/.exec(line)?.[1];
    if (file) {
      current = [];
      if (file !== "/dev/null") ranges.set(normalize(path.join(top, file)), current);
      continue;
    }
    const hunk = /^@@ -\S+ \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (hunk) current.push([Number(hunk[1]), Number(hunk[1]) + Number(hunk[2] ?? 1) - 1]);
  }
  const changed = new Map(
    [...ranges].map(([file, list]) => [file, (line) => list.some(([from, to]) => line >= from && line <= to)]),
  );
  for (const file of git(["ls-files", "-z", "--others", "--exclude-standard"], top).split("\0").filter(Boolean)) {
    changed.set(normalize(path.join(top, file)), () => true);
  }
  return changed;
}

function git(args, cwd) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
    maxBuffer: 256 * 1024 * 1024,
  });
}

/**
 * One spelling for a path, so that git's and Node's agree: links are followed, and on Windows the short
 * form (C:\\Users\\RUNNER~1) is expanded and the case is ignored.
 */
function normalize(file) {
  let full = path.resolve(file);
  try {
    full = realpathSync.native(full);
  } catch {
    // a deleted file
  }
  return process.platform === "win32" ? full.toLowerCase() : full;
}

function toSlashes(file) {
  return file.split(path.sep).join("/");
}
