#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile, chmod } from "node:fs/promises";
import { dirname } from "node:path";

const hook = "#!/bin/sh\nexec npm test\n";

try {
  const hookPath = execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-path", "hooks/pre-commit"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trimEnd();

  await mkdir(dirname(hookPath), { recursive: true });

  try {
    await writeFile(hookPath, hook, { flag: "wx", mode: 0o755 });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;

    if ((await readFile(hookPath, "utf8")) !== hook) {
      throw new Error(
        `An existing hook was left unchanged: ${hookPath}. ` + "Merge it with the npm test hook manually.",
      );
    }
  }

  await chmod(hookPath, 0o755);
  console.log(`Installed pre-commit hook: ${hookPath}`);
} catch (error) {
  console.error(`Failed to install pre-commit hook: ${error.message}`);
  process.exitCode = 1;
}
