import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import { eslintConfig } from "./eslint-config.js";
import { rules } from "./index.js";
import { checkPackageScripts, RULE as SCRIPT_RULE } from "./package-scripts.js";
import { mayHaveProblem } from "./relevant.js";
import { checkFileNames, LINK_RULE, linkMessage } from "./repo-files.js";

const SOURCE = /\.(?:[cm]?[jt]s|[jt]sx)$/;
const PACKAGE_JSON = /(?:^|[\\/])package\.json$/;

// Build output and third-party code: not yours to fix.
const IGNORED_FOLDERS = new Set(
  "node_modules .git dist coverage .next .nuxt .output .turbo vendor vendored compiled".split(" "),
);
const IGNORED_FILES = /\.min\.js$|\.d\.ts$/;

// Below this much code to parse (in characters), starting workers costs more time than it saves.
const PARALLEL_FROM = 6_000_000;
// Each worker loads its own TypeScript parser, so more of them cost a lot of memory.
const DEFAULT_WORKERS = Math.min(4, Math.floor(availableParallelism() / 2));

// Code that only the project's own developers run. Its problems are counted, and shown with --tests.
const TEST_CODE =
  /(?:^|\/)(?:tests?|test-(?:support|helpers|utils)|testing|__tests__|__mocks__|__fixtures__|e2e|specs?|fixtures?|[\w-]+[-_]tests?|integration|bench(?:marks?)?|evals|[\w-]+-evals?)\/|[._-](?:test|vitest|spec|bench|e2e|test-support|test-helpers?|test-utils?|test-harness|fixtures?|scenarios)\.[cm]?[jt]sx?$/i;

// Scripts and settings that only the project's own developers run. Shown after the code that users run.
const DEVELOPER_CODE =
  /(?:^|\/)(?:scripts?|tools?|tooling|build|ci|internal|examples?|playground|www|docs|website|\.[\w-]+)\/|(?:^|\/)[\w.-]+\.config\.[cm]?[jt]s$/i;

// Instructions for AI agents, which are often a link to another file.
const AGENT_FILE =
  /(?:^|\/)(?:(?:CLAUDE|AGENTS|GEMINI)\.md|\.(?:claude|cursor|agents|codex|gemini)(?:\/|$))|copilot-instructions\.md$/;

// sandbox/macos/args.ts, open.linux.js: named after the one system it is for. Not reported, so not fixed either.
const ONE_PLATFORM = /(?:^|[\\/.-])(?:linux|macos|darwin|posix|unix)(?:[\\/]|\.[cm]?[jt]sx?$)/i;

/**
 * Scans files and folders.
 *
 * @param {string[]} targets files or folders
 * @param {{ fix?: boolean, tests?: boolean, usersOnly?: boolean, since?: string, workers?: number }} [options] `since` is
 *   a git ref: only problems on lines changed after the branch left it are returned. `usersOnly` leaves out scripts and
 *   settings that only the project's own developers run. `workers` overrides how many are used.
 * @returns {Promise<{ findings: object[], hidden: number, own: number, scanned: number, unparsed: number, fixed: number }>}
 *   `hidden` counts the problems left out because they are in tests, `own` the ones left out by `usersOnly`.
 */
export async function scan(targets, { fix = false, tests = false, usersOnly = false, since, workers } = {}) {
  const roots = targets.map((target) => path.resolve(target));
  let changed = since === undefined ? null : changedLines(since, roots[0]);

  // A test file that was named on the command line is wanted.
  const isHidden = (file) =>
    !tests &&
    !roots.includes(file) &&
    roots.every((root) => {
      const inside = toSlashes(path.relative(root, file));
      return inside.startsWith("../") || path.isAbsolute(inside) || TEST_CODE.test(inside);
    });
  // By the name from the current folder, or from the scanned one when that is elsewhere: ../tools/app is not a script.
  const isDeveloperCode = (file) => {
    const from = [process.cwd(), ...roots].find((dir) => dir !== file && isInside(dir, file)) ?? path.dirname(file);
    return DEVELOPER_CODE.test(toSlashes(path.relative(from, file)));
  };
  const isFixable = (file) => !isHidden(file) && !(usersOnly && isDeveloperCode(file));
  const isWanted = (file, line) => !changed || Boolean(changed.get(normalize(file))?.(line));

  let all = [...new Set(roots.flatMap(collectFiles))];
  if (changed) all = all.filter((file) => changed.has(normalize(file)));
  let scanned = 0;
  let size = 0;
  const manifests = [];
  const files = [];
  for (const file of all) {
    const text = read(file);
    if (text === null || (!roots.includes(file) && isGenerated(text))) continue;
    scanned++;
    if (PACKAGE_JSON.test(file)) manifests.push({ file, text });
    else if (!ONE_PLATFORM.test(path.relative(process.cwd(), file)) && mayHaveProblem(text)) {
      files.push(file);
      size += text.length;
    }
  }

  // Parse everything as ES modules first; files that only parse as CommonJS get a second pass.
  workers ??= size >= PARALLEL_FROM ? DEFAULT_WORKERS : 1;
  let results = await lint(files, { sourceType: "module", fix: fix && !changed, roots, workers });
  const retry = results.filter(isParseFailure).map((r) => r.filePath);
  const isCommonJs = new Set(retry);
  if (retry.length > 0) {
    const again = new Map(
      (await lint(retry, { sourceType: "commonjs", fix: fix && !changed, roots, workers: 1 })).map((r) => [
        r.filePath,
        r,
      ]),
    );
    results = results.map((r) => again.get(r.filePath) ?? r);
  }
  let fixed = 0;
  if (fix && changed) {
    // Only the changed lines are rewritten: the rest of an old file is not part of the change. A fix can add
    // an import and move the lines, so after each round git is asked again which lines are new.
    const rewritten = new Set();
    for (let round = 0; round < 10; round++) {
      const open = results.filter((r) => isFixable(r.filePath) && applyFixes(r, (line) => isWanted(r.filePath, line)));
      if (open.length === 0) break;
      changed = changedLines(since, roots[0]);
      for (const { filePath: file } of open) {
        rewritten.add(file);
        const sourceType = isCommonJs.has(file) ? "commonjs" : "module";
        const [next] = await lint([file], { sourceType, fix: false, roots, workers: 1 });
        results = results.map((r) => (r.filePath === file ? next : r));
      }
    }
    fixed = rewritten.size;
  } else if (fix) {
    const write = results.filter((r) => r.output !== undefined && isFixable(r.filePath));
    await ESLint.outputFixes(write);
    fixed = write.length;
  }

  const found = [];
  for (const result of results) {
    if (isParseFailure(result)) continue;
    for (const m of result.messages) {
      if (!m.ruleId?.startsWith("winproof/") || !isWanted(result.filePath, m.line)) continue;
      found.push(finding(result.filePath, m.ruleId.replace(/^winproof\//, ""), m, Boolean(m.fix)));
    }
  }
  for (const { file, text } of manifests) {
    for (const { developer, ...problem } of checkPackageScripts(text)) {
      if (!isWanted(file, problem.line)) continue;
      found.push({ ...finding(file, SCRIPT_RULE, problem, false), script: problem.name, developer });
    }
  }
  const unsafe = [];
  for (const root of roots) unsafe.push(...checkRepository(root, changed));
  // Nobody can clone the repository when one of these is in it, so a test folder is no excuse.
  found.push(
    ...unsafe.map((u) => {
      const f = finding(u.path, u.rule, { line: 1, column: 1, message: u.message }, false);
      return { ...f, developer: Boolean(u.developer), always: u.certain };
    }),
  );
  for (const f of found) f.developer ||= isDeveloperCode(f.path);
  const order = (f) => (f.security ? 0 : 1) + (f.developer ? 2 : 0);
  const visible = found.filter((f) => f.always || !isHidden(f.path));
  const findings = visible
    .filter((f) => f.always || !usersOnly || !f.developer)
    .map(({ always: _, ...f }) => ({ ...f, code: codeAt(f) }))
    .sort((a, b) => order(a) - order(b));
  return {
    findings,
    hidden: found.length - visible.length,
    own: visible.length - findings.length,
    scanned,
    unparsed: results.filter(isParseFailure).length,
    fixed,
  };
}

/** Writes the fixes of one result that do not overlap. Returns false when there are none. */
function applyFixes(result, isWantedLine) {
  const fixes = result.messages
    .filter((m) => m.fix && isWantedLine(m.line))
    .map((m) => m.fix)
    .sort((a, b) => a.range[0] - b.range[0]);
  if (fixes.length === 0) return false;
  const text = readFileSync(result.filePath, "utf8");
  // ESLint counts from after the byte order mark.
  const offset = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  let output = "";
  let end = 0;
  for (const { range, text: replacement } of fixes) {
    if (range[0] + offset < end) continue;
    output += text.slice(end, range[0] + offset) + replacement;
    end = range[1] + offset;
  }
  writeFileSync(result.filePath, output + text.slice(end));
  return true;
}

function finding(file, rule, { line, column, message, messageId = null }, fixable) {
  const name = toSlashes(path.relative(process.cwd(), file));
  const security = Boolean(rules[rule]?.meta.docs.security);
  return {
    path: file,
    file: name,
    line,
    column,
    rule,
    message,
    messageId,
    fixable,
    security,
    developer: false,
  };
}

/** The line of a finding, or null for a finding about the file itself. */
function codeAt({ path: file, line, rule }) {
  if (!rules[rule] && rule !== SCRIPT_RULE) return null;
  const text = read(file)?.split("\n")[line - 1]?.trim() ?? "";
  return text.length > 110 ? `${text.slice(0, 107)}...` : text;
}

/** File names and links that git tracks and Windows cannot write. */
function checkRepository(root, changed) {
  if (!statSync(root).isDirectory()) return [];
  let files;
  try {
    files = git(["ls-files", "-z", "--stage"], root)
      .split("\0")
      .filter(Boolean)
      .map((line) => ({ mode: line.slice(0, 6), path: line.slice(line.indexOf("\t") + 1) }));
  } catch {
    return [];
  }
  const isNew = (file) => !changed || changed.has(normalize(path.join(root, file)));
  const { names, links } = checkFileNames(files);
  const found = names.filter((n) => isNew(n.path));
  // One report for all links, at the one that matters most.
  const shown = links.filter((file) => isNew(file) && !TEST_CODE.test(file) && !isIgnored(file));
  shown.sort((a, b) => AGENT_FILE.test(b) - AGENT_FILE.test(a));
  if (shown.length > 0) {
    found.push({
      path: shown[0],
      rule: LINK_RULE,
      message: linkMessage(shown, AGENT_FILE.test(shown[0])),
      certain: false,
      // Links trouble the people who work on the project more than the ones who use it.
      developer: true,
    });
  }
  return found.map((f) => ({ ...f, path: path.join(root, f.path) }));
}

/** ESLint skips files outside its working directory, so files elsewhere get a run of their own. */
async function lint(files, { roots, ...options }) {
  const groups = new Map();
  for (const file of files) {
    const cwd = [process.cwd(), ...roots].find((dir) => dir !== file && isInside(dir, file)) ?? path.dirname(file);
    if (!groups.has(cwd)) groups.set(cwd, []);
    groups.get(cwd).push(file);
  }
  const results = [];
  for (const [cwd, group] of groups) results.push(...(await lintIn(cwd, group, options)));
  return results;
}

async function lintIn(cwd, files, { sourceType, fix, workers }) {
  if (workers > 1) {
    // Workers load the configuration from a file, because a plugin cannot be sent to them.
    const overrideConfigFile = fileURLToPath(new URL("./eslint-config-file.js", import.meta.url));
    return withoutConcurrencyAdvice(() =>
      new ESLint({ cwd, fix, overrideConfigFile, concurrency: workers }).lintFiles(files),
    );
  }
  // Loading the TypeScript parser takes most of the start-up time, so skip it for plain JavaScript files.
  const typescript = files.some((file) => /\.(?:[cm]?ts|tsx)$/.test(file));
  const overrideConfig = await eslintConfig({ sourceType, typescript });
  return new ESLint({ cwd, fix, overrideConfigFile: true, overrideConfig }).lintFiles(files);
}

/** On a busy computer ESLint advises to change its concurrency setting, which people who run winproof don't have. */
async function withoutConcurrencyAdvice(run) {
  const { emitWarning } = process;
  process.emitWarning = (warning, ...rest) => {
    if (rest[0] !== "ESLintPoorConcurrencyWarning") emitWarning.call(process, warning, ...rest);
  };
  try {
    return await run();
  } finally {
    process.emitWarning = emitWarning;
  }
}

function isInside(dir, file) {
  const inside = path.relative(dir, file);
  return !inside.startsWith("..") && !path.isAbsolute(inside);
}

function isParseFailure(result) {
  return result.messages.some((m) => m.fatal);
}

/** Source files and package.json files in `target`: what git tracks or would track, or else every file. */
function collectFiles(target) {
  if (!existsSync(target)) throw new Error(`no such file or folder: ${target}`);
  if (statSync(target).isFile()) return isSource(target) ? [target] : [];
  let files = [];
  try {
    files = git(["ls-files", "-z", "--cached", "--others", "--exclude-standard"], target).split("\0");
  } catch {
    // not in a git work tree
  }
  // A folder git ignores (or an empty one) is still scanned when asked for by name.
  if (!files.some(Boolean)) files = [...walk(target, "")];
  return files.filter((f) => isSource(f) && !isIgnored(f)).map((f) => path.join(target, f));
}

function* walk(root, folder) {
  for (const entry of readdirSync(path.join(root, folder), { withFileTypes: true })) {
    const inside = folder ? `${folder}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (!IGNORED_FOLDERS.has(entry.name)) yield* walk(root, inside);
    } else if (entry.isFile()) {
      yield inside;
    }
  }
}

function isSource(file) {
  return SOURCE.test(file) || PACKAGE_JSON.test(file);
}

function isIgnored(file) {
  return (
    IGNORED_FILES.test(file) ||
    file
      .split("/")
      .slice(0, -1)
      .some((folder) => IGNORED_FOLDERS.has(folder))
  );
}

/** The text of a file, or null for one that git tracks but that is gone. */
function read(file) {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return null;
  }
}

/** Minified or bundled output: a few very long lines. */
function isGenerated(text) {
  return text.length >= 5000 && text.length / text.split("\n").length > 300;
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
