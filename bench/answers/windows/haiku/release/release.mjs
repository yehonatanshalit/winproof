#!/usr/bin/env node
// release.mjs - Bump version, commit, tag, and publish to npm.
// Usage: node release.mjs [patch|minor|major]   (default: patch)
// Requires Node.js 22+.

import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import process from "node:process";

const PKG_PATH = resolve(process.cwd(), "package.json");
const BUMP_TYPES = ["patch", "minor", "major"];
const IS_WIN = process.platform === "win32";

function fail(message) {
  console.error(`\u2716 ${message}`);
  process.exit(1);
}

function log(message) {
  console.log(`\u2192 ${message}`);
}

/**
 * Run a command synchronously. Throws on non-zero exit.
 * On Windows, npm is a .cmd shim, which requires a shell to execute.
 */
function run(command, args, { capture = false } = {}) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
    shell: IS_WIN,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const details = capture ? `\n${result.stderr || result.stdout}` : "";
    throw new Error(`"${[command, ...args].join(" ")}" exited with code ${result.status}${details}`);
  }
  return capture ? result.stdout.trim() : "";
}

function ensureCleanWorkingTree() {
  let status;
  try {
    status = run("git", ["status", "--porcelain"], { capture: true });
  } catch (err) {
    fail(`Not a git repository or git is unavailable.\n${err.message}`);
  }
  if (status !== "") {
    console.error(status);
    fail("Git working tree is not clean. Commit or stash your changes first.");
  }
}

function readPackage() {
  let raw;
  try {
    raw = readFileSync(PKG_PATH, "utf8");
  } catch {
    fail(`Could not read ${PKG_PATH}`);
  }
  let pkg;
  try {
    pkg = JSON.parse(raw);
  } catch (err) {
    fail(`Invalid JSON in package.json: ${err.message}`);
  }
  if (!pkg.name || !pkg.version) {
    fail('package.json must contain "name" and "version".');
  }
  return { raw, pkg };
}

function bumpVersion(current, type) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(current);
  if (!match) {
    fail(`Unsupported version "${current}". Expected plain MAJOR.MINOR.PATCH.`);
  }
  let [major, minor, patch] = match.slice(1).map(Number);
  switch (type) {
    case "major":
      major += 1;
      minor = 0;
      patch = 0;
      break;
    case "minor":
      minor += 1;
      patch = 0;
      break;
    case "patch":
      patch += 1;
      break;
  }
  return `${major}.${minor}.${patch}`;
}

function main() {
  const type = process.argv[2] ?? "patch";
  if (!BUMP_TYPES.includes(type)) {
    fail(`Invalid bump type "${type}". Use one of: ${BUMP_TYPES.join(", ")}.`);
  }

  // 1. Verify the git tree is clean.
  ensureCleanWorkingTree();
  log("Git working tree is clean.");

  // 2. Bump the version in package.json.
  const { raw, pkg } = readPackage();
  const oldVersion = pkg.version;
  const newVersion = bumpVersion(oldVersion, type);
  const tag = `v${newVersion}`;

  try {
    run("git", ["rev-parse", "--verify", "--quiet", `refs/tags/${tag}`], { capture: true });
    fail(`Tag ${tag} already exists.`);
  } catch (err) {
    if (err.message.startsWith("Tag ")) throw err;
    // Tag does not exist, which is what we want.
  }

  const indent = raw.match(/^[ \t]+(?=")/m)?.[0] ?? "  ";
  pkg.version = newVersion;
  writeFileSync(PKG_PATH, JSON.stringify(pkg, null, indent) + "\n");
  log(`Bumped version ${oldVersion} \u2192 ${newVersion} (${type}).`);

  // 3. Commit and tag. Roll back on failure.
  let committed = false;
  let tagged = false;
  try {
    run("git", ["add", "package.json"]);
    run("git", ["commit", "-m", `chore(release): ${tag}`]);
    committed = true;
    log(`Committed release ${tag}.`);

    run("git", ["tag", "-a", tag, "-m", `Release ${tag}`]);
    tagged = true;
    log(`Created tag ${tag}.`);

    // 4. Publish to npm.
    log(`Publishing ${pkg.name}@${newVersion} to npm...`);
    run("npm", ["publish"]);
    log(`Published ${pkg.name}@${newVersion}.`);
  } catch (err) {
    console.error(`\n\u2716 Release failed: ${err.message}`);
    console.error("Rolling back local release changes...");
    try {
      if (tagged) run("git", ["tag", "-d", tag]);
      if (committed) run("git", ["reset", "--hard", "HEAD~1"]);
      else writeFileSync(PKG_PATH, raw);
      console.error("Rollback complete.");
    } catch (rollbackErr) {
      console.error(`Rollback failed: ${rollbackErr.message}`);
      console.error(`Manually remove tag ${tag} and reset the release commit if needed.`);
    }
    process.exit(1);
  }

  // 5. Push the commit and tag.
  try {
    run("git", ["push"]);
    run("git", ["push", "origin", tag]);
    log(`Pushed commit and tag ${tag}.`);
  } catch (err) {
    console.error(`\n\u26A0 Published, but pushing to git failed: ${err.message}`);
    console.error(`Run "git push && git push origin ${tag}" manually.`);
    process.exit(1);
  }

  console.log(`\n\u2714 Release ${tag} complete.`);
}

main();
