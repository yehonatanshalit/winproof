#!/usr/bin/env node
// release.mjs — usage: node release.mjs <patch|minor|major> [--dry-run] [--tag <npm-dist-tag>] [--otp <code>]

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const pkgPath = resolve(root, "package.json");
const isWin = process.platform === "win32";

const args = process.argv.slice(2);
const bump = args.find((a) => !a.startsWith("--") && ["patch", "minor", "major"].includes(a));
const dryRun = args.includes("--dry-run");

function optValue(name) {
  const i = args.indexOf(name);
  if (i === -1) return undefined;
  const v = args[i + 1];
  if (!v || v.startsWith("--")) fail(`Option ${name} requires a value.`);
  return v;
}

function fail(msg) {
  console.error(`\nError: ${msg}`);
  process.exit(1);
}

function run(cmd, cmdArgs, opts = {}) {
  return execFileSync(cmd, cmdArgs, {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
    // npm is a .cmd shim on Windows and needs a shell
    shell: isWin && cmd === "npm",
    ...opts,
  }).trim();
}

function runVisible(cmd, cmdArgs) {
  execFileSync(cmd, cmdArgs, {
    cwd: root,
    stdio: "inherit",
    shell: isWin && cmd === "npm",
  });
}

function bumpVersion(version, type) {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!m) fail(`Cannot bump version "${version}": only plain x.y.z versions are supported.`);
  let [major, minor, patch] = m.slice(1).map(Number);
  if (type === "major") {
    major++;
    minor = 0;
    patch = 0;
  } else if (type === "minor") {
    minor++;
    patch = 0;
  } else patch++;
  return `${major}.${minor}.${patch}`;
}

if (!bump) {
  fail("Specify a bump type: node release.mjs <patch|minor|major> [--dry-run] [--tag <dist-tag>] [--otp <code>]");
}

const distTag = optValue("--tag");
const otp = optValue("--otp");

// 1. Ensure we're in a git repo and the tree is clean
try {
  run("git", ["rev-parse", "--is-inside-work-tree"]);
} catch {
  fail("Not inside a git repository.");
}

const status = run("git", ["status", "--porcelain"]);
if (status) {
  fail(`Git working tree is not clean:\n${status}`);
}

const branch = run("git", ["rev-parse", "--abbrev-ref", "HEAD"]);
if (branch === "HEAD") fail("Detached HEAD; check out a branch first.");

// 2. Read package.json and compute new version
const raw = readFileSync(pkgPath, "utf8");
const pkg = JSON.parse(raw);
if (pkg.private) fail('package.json has "private": true; refusing to publish.');
if (!pkg.name || !pkg.version) fail('package.json must have "name" and "version".');

const oldVersion = pkg.version;
const newVersion = bumpVersion(oldVersion, bump);
const tagName = `v${newVersion}`;

const existingTag = run("git", ["tag", "--list", tagName]);
if (existingTag) fail(`Tag ${tagName} already exists.`);

console.log(`Releasing ${pkg.name}: ${oldVersion} -> ${newVersion} (${bump}) on branch ${branch}`);

if (dryRun) {
  console.log("\n[dry-run] Would write package.json, commit, tag, push and publish.");
  const publishArgs = ["publish", "--dry-run"];
  if (distTag) publishArgs.push("--tag", distTag);
  runVisible("npm", publishArgs);
  process.exit(0);
}

// 3. Bump version in package.json (preserve indentation and trailing newline)
const indentMatch = /^([ \t]+)"/m.exec(raw);
const indent = indentMatch ? indentMatch[1] : 2;
const eol = raw.includes("\r\n") ? "\r\n" : "\n";
let out = JSON.stringify({ ...pkg, version: newVersion }, null, indent);
if (eol === "\r\n") out = out.replace(/\n/g, eol);
if (raw.endsWith("\n")) out += eol;

writeFileSync(pkgPath, out);

// Keep package-lock.json in sync if present
try {
  runVisible("npm", ["install", "--package-lock-only", "--ignore-scripts"]);
} catch {
  // not fatal
}

function rollback() {
  console.error("Rolling back local changes...");
  try {
    run("git", ["checkout", "--", "."]);
  } catch (e) {
    console.error("Rollback failed; please check `git status`.");
  }
}

try {
  // 4. Commit and tag
  const files = ["package.json"];
  if (run("git", ["ls-files", "package-lock.json"])) files.push("package-lock.json");
  run("git", ["add", ...files]);
  run("git", ["commit", "-m", `chore(release): ${tagName}`]);
  run("git", ["tag", "-a", tagName, "-m", `Release ${tagName}`]);
} catch (err) {
  rollback();
  fail(`Commit/tag failed: ${err.message}`);
}

// 5. Publish to npm (before pushing, so a failed publish doesn't leave a pushed tag)
try {
  const publishArgs = ["publish"];
  if (distTag) publishArgs.push("--tag", distTag);
  if (otp) publishArgs.push("--otp", otp);
  runVisible("npm", publishArgs);
} catch (err) {
  console.error(`\nnpm publish failed: ${err.message}`);
  console.error(`The release commit and tag ${tagName} exist locally but were NOT pushed.`);
  console.error(`To undo: git tag -d ${tagName} && git reset --hard HEAD~1`);
  console.error(`To retry: npm publish`);
  process.exit(1);
}

// 6. Push commit and tag
try {
  runVisible("git", ["push", "origin", branch]);
  runVisible("git", ["push", "origin", tagName]);
} catch (err) {
  console.error(`\nPublished ${pkg.name}@${newVersion}, but pushing to git failed: ${err.message}`);
  console.error(`Push manually: git push origin ${branch} && git push origin ${tagName}`);
  process.exit(1);
}

console.log(`\nReleased ${pkg.name}@${newVersion} (${tagName}).`);
