#!/usr/bin/env node
import { cp, readFile, writeFile, access } from "node:fs/promises";
import { constants } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const templateDir = path.join(scriptDir, "templates", "basic");

async function exists(p) {
  try {
    await access(p, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

function run(cmd, args, cwd) {
  const result = spawnSync(cmd, args, {
    cwd,
    stdio: "inherit",
    // On Windows, npm is a .cmd shim and needs a shell to resolve.
    shell: process.platform === "win32",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`"${[cmd, ...args].join(" ")}" exited with code ${result.status}`);
  }
}

async function main() {
  const name = process.argv[2];
  if (!name) {
    console.error("Usage: node create-app.mjs <project-name>");
    process.exitCode = 1;
    return;
  }

  const targetDir = path.resolve(process.cwd(), name);

  if (!(await exists(templateDir))) {
    throw new Error(`Template folder not found: ${templateDir}`);
  }
  if (await exists(targetDir)) {
    throw new Error(`Target already exists: ${targetDir}`);
  }

  // Copy the template into the new folder.
  await cp(templateDir, targetDir, { recursive: true, errorOnExist: true, force: false });

  // Set the project name in package.json.
  const pkgPath = path.join(targetDir, "package.json");
  const pkg = JSON.parse(await readFile(pkgPath, "utf8"));
  pkg.name = path.basename(targetDir);
  await writeFile(pkgPath, JSON.stringify(pkg, null, 2) + "\n", "utf8");

  console.log(`Created ${targetDir}`);

  // Install dependencies, then initialise git.
  run("npm", ["install"], targetDir);
  run("git", ["init"], targetDir);

  console.log(`Done. Project "${pkg.name}" is ready in ${targetDir}`);
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exitCode = 1;
});
