#!/usr/bin/env node
// release.mjs — bump version, commit, tag and publish to npm.
// Usage: node release.mjs <patch|minor|major> [--dry-run] [--tag <dist-tag>] [--otp <code>] [--no-push]

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const root = dirname(fileURLToPath(import.meta.url));
const pkgPath = join(root, "package.json");

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    "dry-run": { type: "boolean", default: false },
    "no-push": { type: "boolean", default: false },
    tag: { type: "string" },
    otp: { type: "string" },
    help: { type: "boolean", short: "h", default: false },
  },
});

const usage = "Usage: node release.mjs <patch|minor|major> [--dry-run] [--tag <dist-tag>] [--otp <code>] [--no-push]";

function fail(message) {
  console.error(`Error: ${message}`);
  process.exit(1);
}

if (values.help) {
  console.log(usage);
  process.exit(0);
}

const bump = positionals[0];
if (!["patch", "minor", "major"].includes(bump) || positionals.length !== 1) {
  console.error(usage);
  process.exit(1);
}

const dryRun = values["dry-run"];

function run(cmd, args, { capture = false, mutates = false } = {}) {
  const display = `${cmd} ${args.join(" ")}`;
  if (dryRun && mutates) {
    console.log(`[dry-run] ${display}`);
    return "";
  }
  if (!capture) console.log(`$ ${display}`);
  try {
    const out = execFileSync(cmd, args, {
      cwd: root,
      encoding: "utf8",
      stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
      // npm is a real executable on Mac/Linux; shell not needed.
    });
    return capture ? out.trim() : "";
  } catch (err) {
    fail(`Command failed: ${display}`);
  }
}

const git = (args, opts) => run("git", args, opts);

// 1. Preconditions
if (git(["rev-parse", "--is-inside-work-tree"], { capture: true }) !== "true") {
  fail("Not inside a git repository.");
}

if (git(["status", "--porcelain"], { capture: true }) !== "") {
  fail("Git working tree is not clean. Commit or stash your changes first.");
}

const branch = git(["rev-parse", "--abbrev-ref", "HEAD"], { capture: true });
if (branch === "HEAD") {
  fail("Detached HEAD. Check out a branch before releasing.");
}

// 2. Compute the new version
const raw = readFileSync(pkgPath, "utf8");
const pkg = JSON.parse(raw);

if (pkg.private) fail('package.json has "private": true; refusing to publish.');

const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(pkg.version ?? "");
if (!match) {
  fail(`Unsupported current version "${pkg.version}". Expected plain MAJOR.MINOR.PATCH.`);
}

let [major, minor, patch] = match.slice(1).map(Number);
if (bump === "major") {
  major += 1;
  minor = 0;
  patch = 0;
} else if (bump === "minor") {
  minor += 1;
  patch = 0;
} else {
  patch += 1;
}

const newVersion = `${major}.${minor}.${patch}`;
const tagName = `v${newVersion}`;

if (git(["tag", "--list", tagName], { capture: true }) !== "") {
  fail(`Tag ${tagName} already exists.`);
}

console.log(`Releasing ${pkg.name}: ${pkg.version} -> ${newVersion} (${bump}) on branch ${branch}`);

// 3. Write package.json (preserve indentation and trailing newline)
const indentMatch = /^([ \t]+)"/m.exec(raw);
const indent = indentMatch ? indentMatch[1] : 2;
const eol = raw.includes("\r\n") ? "\r\n" : "\n";
pkg.version = newVersion;
let next = JSON.stringify(pkg, null, indent);
if (eol === "\r\n") next = next.replace(/\n/g, eol);
if (raw.endsWith("\n")) next += eol;

if (dryRun) {
  console.log(`[dry-run] write package.json version ${newVersion}`);
} else {
  writeFileSync(pkgPath, next);
}

// Stage package.json and the lockfiles if they are tracked and present
const toStage = ["package.json"];
for (const lock of ["package-lock.json", "npm-shrinkwrap.json"]) {
  try {
    git(["ls-files", "--error-unmatch", lock], { capture: true });
    toStage.push(lock);
  } catch {
    // not tracked
  }
}

// Keep the lockfile in sync without creating its own commit or tag
if (toStage.length > 1 && !dryRun) {
  run("npm", ["install", "--package-lock-only", "--ignore-scripts", "--no-audit", "--no-fund"]);
}

// 4. Commit and tag
git(["add", ...toStage], { mutates: true });
git(["commit", "-m", `Release ${tagName}`], { mutates: true });
git(["tag", "-a", tagName, "-m", `Release ${tagName}`], { mutates: true });

// 5. Publish
const publishArgs = ["publish"];
if (values.tag) publishArgs.push("--tag", values.tag);
if (values.otp) publishArgs.push("--otp", values.otp);
if (dryRun) publishArgs.push("--dry-run");

try {
  run("npm", publishArgs);
} catch {
  // run() exits on failure; unreachable
}

// 6. Push commit and tag
if (values["no-push"]) {
  console.log(`Skipping push. Run: git push origin ${branch} && git push origin ${tagName}`);
} else {
  git(["push", "origin", branch], { mutates: true });
  git(["push", "origin", tagName], { mutates: true });
}

console.log(dryRun ? `Dry run complete for ${tagName}.` : `Released ${tagName}.`);
