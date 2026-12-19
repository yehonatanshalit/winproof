#!/usr/bin/env node
// Node.js 22. Usage: node release.mjs patch|minor|major
// Run from the repository root. Commits and tags remain local; nothing is pushed.

import { spawnSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { resolve } from "node:path";

const [bump, ...extra] = process.argv.slice(2);

if (!["patch", "minor", "major"].includes(bump) || extra.length) {
  console.error("Usage: node release.mjs patch|minor|major");
  process.exit(1);
}

const cwd = process.cwd();

function run(command, args, capture = false) {
  const result = spawnSync(command, args, {
    cwd,
    shell: false,
    encoding: "utf8",
    stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
  });

  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(" ")} failed` +
        (result.signal ? ` (${result.signal})` : ` (exit ${result.status})`) +
        (capture && result.stderr ? `:\n${result.stderr.trim()}` : ""),
    );
  }

  return capture ? result.stdout.trim() : "";
}

function requireCleanTree() {
  const status = run("git", ["status", "--porcelain=v1", "--untracked-files=all", "--ignore-submodules=none"], true);
  if (status) throw new Error(`Git tree is not clean:\n${status}`);
}

let releaseCreated = false;
let publishAttempted = false;

try {
  if (Number(process.versions.node.split(".")[0]) < 22) {
    throw new Error("Node.js 22 or newer is required.");
  }

  const root = run("git", ["rev-parse", "--show-toplevel"], true);
  if (realpathSync(root) !== realpathSync(cwd)) {
    throw new Error("Run this script from the Git repository root.");
  }

  run("git", ["symbolic-ref", "--quiet", "HEAD"], true);
  run("git", ["rev-parse", "--verify", "HEAD"], true);
  run("git", ["ls-files", "--error-unmatch", "package.json"], true);
  requireCleanTree();

  const pkg = JSON.parse(readFileSync(resolve(cwd, "package.json"), "utf8"));
  if (!pkg.name || typeof pkg.version !== "string") {
    throw new Error("package.json must contain a name and version.");
  }
  if (pkg.private === true) {
    throw new Error("Cannot publish a package marked private.");
  }
  if (pkg.workspaces) {
    throw new Error("This script supports single-package repositories only.");
  }

  run("npm", ["--version"], true);

  // npm updates package.json and lockfiles, runs version lifecycle scripts,
  // creates the release commit, and creates an annotated v-prefixed tag.
  run("npm", [
    "version",
    bump,
    "--git-tag-version=true",
    "--commit-hooks=true",
    "--ignore-scripts=false",
    "--tag-version-prefix=v",
    "--message=Release %s",
  ]);
  releaseCreated = true;

  // Refuse publication if a lifecycle script left uncommitted changes.
  requireCleanTree();

  const released = JSON.parse(readFileSync(resolve(cwd, "package.json"), "utf8"));
  const tag = `v${released.version}`;
  const head = run("git", ["rev-parse", "HEAD"], true);
  const taggedCommit = run("git", ["rev-parse", `${tag}^{commit}`], true);

  if (head !== taggedCommit) {
    throw new Error(`Release tag ${tag} does not point to HEAD.`);
  }

  publishAttempted = true;
  // Honors .npmrc and package.json publishConfig, including registry/access.
  run("npm", ["publish"]);

  console.log(`Published ${released.name}@${released.version}; local tag: ${tag}`);
} catch (error) {
  console.error(`Release failed: ${error.message}`);
  if (publishAttempted) {
    console.error(
      "Publication may have reached the registry. Verify its state before retrying. " +
        "The release commit and tag have been preserved.",
    );
  } else if (releaseCreated) {
    console.error("The release commit and tag have been preserved.");
  } else {
    console.error("Inspect Git status and tags before retrying; no rollback was attempted.");
  }
  process.exitCode = 1;
}
