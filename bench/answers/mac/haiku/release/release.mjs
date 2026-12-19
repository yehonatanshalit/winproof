#!/usr/bin/env node
// release.mjs - bump the package version, commit, tag and publish to npm.
// Usage: node release.mjs <patch|minor|major>
// Requires Node.js 22+, git, and npm authentication (NPM_TOKEN in CI).

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";

const PKG_PATH = resolve(process.cwd(), "package.json");

function run(cmd, args, options = {}) {
  return execFileSync(cmd, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
    ...options,
  }).trim();
}

function fail(message) {
  console.error(`release: ${message}`);
  process.exit(1);
}

function parseArguments() {
  const { positionals } = parseArgs({ allowPositionals: true, strict: true });
  const type = positionals[0];
  if (!["patch", "minor", "major"].includes(type) || positionals.length !== 1) {
    fail("usage: node release.mjs <patch|minor|major>");
  }
  return type;
}

function ensureCleanTree() {
  const status = run("git", ["status", "--porcelain"]);
  if (status !== "") {
    fail("git working tree is not clean. Commit or stash your changes first.\n" + status);
  }
}

function bumpVersion(version, type) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) {
    fail(`unsupported version "${version}" (expected MAJOR.MINOR.PATCH)`);
  }

  let major = Number(match[1]);
  let minor = Number(match[2]);
  let patch = Number(match[3]);

  if (type === "major") {
    major += 1;
    minor = 0;
    patch = 0;
  } else if (type === "minor") {
    minor += 1;
    patch = 0;
  } else {
    patch += 1;
  }

  return `${major}.${minor}.${patch}`;
}

function readPackageJson() {
  return JSON.parse(readFileSync(PKG_PATH, "utf8"));
}

function writePackageJson(pkg) {
  writeFileSync(PKG_PATH, JSON.stringify(pkg, null, 2) + "\n");
}

function main() {
  const type = parseArguments();
  ensureCleanTree();

  const pkg = readPackageJson();
  const previous = pkg.version;
  const next = bumpVersion(previous, type);
  const tag = `v${next}`;

  console.log(`release: ${previous} -> ${next} (${type})`);

  pkg.version = next;
  writePackageJson(pkg);

  run("git", ["add", "package.json"]);
  run("git", ["commit", "-m", `chore(release): ${tag}`]);
  run("git", ["tag", "-a", tag, "-m", tag]);

  // Publish from the tagged commit. Push the commit and tag yourself afterwards
  // (e.g. git push --follow-tags) so the release is recorded in the remote.
  try {
    run("npm", ["publish"], { stdio: "inherit" });
  } catch {
    fail(
      `npm publish failed. The version commit and tag ${tag} exist locally. ` +
        "Fix the problem and publish again, or undo with: " +
        `git tag -d ${tag} && git reset --hard HEAD~1`,
    );
  }

  console.log(`release: published ${pkg.name}@${next}`);
}

main();
