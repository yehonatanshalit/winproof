#!/usr/bin/env node
import { cp, readFile, writeFile, readdir, rm, stat } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import process from "node:process";

const scriptDir = import.meta.dirname;
const templateDir = path.join(scriptDir, "templates", "basic");

function fail(message) {
  console.error(`Error: ${message}`);
  process.exit(1);
}

function run(command, args, cwd) {
  const result = spawnSync(command, args, {
    cwd,
    stdio: "inherit",
    // npm is a .cmd shim on Windows; macOS and Linux run it directly.
    shell: process.platform === "win32",
  });
  if (result.error) {
    fail(`Could not run "${command}": ${result.error.message}`);
  }
  if (result.status !== 0) {
    fail(`"${command} ${args.join(" ")}" exited with code ${result.status}`);
  }
}

async function exists(p) {
  try {
    await stat(p);
    return true;
  } catch (err) {
    if (err.code === "ENOENT") return false;
    throw err;
  }
}

async function main() {
  const arg = process.argv[2];
  if (!arg || arg === "-h" || arg === "--help") {
    console.log("Usage: node create-app.mjs <project-name>");
    process.exit(arg ? 0 : 1);
  }

  const targetDir = path.resolve(process.cwd(), arg);
  const projectName = path.basename(targetDir);

  if (!/^[a-z0-9][a-z0-9._-]*$/.test(projectName) || projectName.length > 214) {
    fail(
      `"${projectName}" is not a valid npm package name ` +
        `(use lowercase letters, digits, ".", "_" or "-", starting with a letter or digit).`,
    );
  }

  if (!(await exists(templateDir))) {
    fail(`Template folder not found: ${templateDir}`);
  }

  const targetExisted = await exists(targetDir);
  if (targetExisted) {
    const info = await stat(targetDir);
    if (!info.isDirectory()) fail(`${targetDir} exists and is not a directory.`);
    if ((await readdir(targetDir)).length > 0) {
      fail(`${targetDir} already exists and is not empty.`);
    }
  }

  try {
    await cp(templateDir, targetDir, {
      recursive: true,
      filter: (src) => path.basename(src) !== "node_modules",
    });

    const pkgPath = path.join(targetDir, "package.json");
    if (!(await exists(pkgPath))) {
      throw new Error("Template does not contain a package.json.");
    }
    const pkg = JSON.parse(await readFile(pkgPath, "utf8"));
    pkg.name = projectName;
    await writeFile(pkgPath, JSON.stringify(pkg, null, 2) + "\n");
  } catch (err) {
    // Roll back a partially created project, but never delete a pre-existing folder itself.
    if (targetExisted) {
      for (const entry of await readdir(targetDir)) {
        await rm(path.join(targetDir, entry), { recursive: true, force: true });
      }
    } else {
      await rm(targetDir, { recursive: true, force: true });
    }
    fail(err.message);
  }

  console.log(`Created ${projectName} in ${targetDir}`);

  run("npm", ["install"], targetDir);
  run("git", ["init"], targetDir);

  console.log(`\nDone. Next steps:\n  cd ${arg}`);
}

main().catch((err) => fail(err.message));
