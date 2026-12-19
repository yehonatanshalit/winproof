#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile, chmod } from "node:fs/promises";
import { join } from "node:path";

const hookContent = "#!/bin/sh\nexec npm test\n";

try {
  // Verify that the current directory belongs to a working repository.
  execFileSync("git", ["rev-parse", "--show-toplevel"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });

  // Respect core.hooksPath and Git worktrees.
  const hooksDirectory = execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-path", "hooks"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trimEnd();

  const hookPath = join(hooksDirectory, "pre-commit");
  await mkdir(hooksDirectory, { recursive: true });

  try {
    await writeFile(hookPath, hookContent, {
      encoding: "utf8",
      mode: 0o755,
      flag: "wx",
    });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;

    const existing = await readFile(hookPath, "utf8");
    if (existing !== hookContent) {
      throw new Error(`Refusing to overwrite an existing hook: ${hookPath}`);
    }
  }

  await chmod(hookPath, 0o755);
  console.log(`Installed pre-commit hook: ${hookPath}`);
  console.log("Commits will run npm test unless Git hooks are bypassed.");
} catch (error) {
  console.error(`Failed to install pre-commit hook: ${error.message}`);
  process.exitCode = 1;
}
