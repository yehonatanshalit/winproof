#!/usr/bin/env node
import { cp, access, readFile, writeFile, stat } from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";

const projectName = process.argv[2];

if (!projectName) {
  console.error("Usage: node create-app.mjs <project-name>");
  process.exit(1);
}

const templateDir = path.join(import.meta.dirname, "templates", "basic");
const targetDir = path.resolve(process.cwd(), projectName);

async function exists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

function run(command, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      stdio: "inherit",
      // npm and git need a shell on Windows (npm is npm.cmd there)
      shell: process.platform === "win32",
    });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`"${command} ${args.join(" ")}" exited with code ${code}`));
    });
  });
}

async function main() {
  const templateStat = await stat(templateDir).catch(() => null);
  if (!templateStat || !templateStat.isDirectory()) {
    throw new Error(`Template folder not found: ${templateDir}`);
  }

  if (await exists(targetDir)) {
    throw new Error(`Target already exists: ${targetDir}`);
  }

  console.log(`Creating ${projectName} in ${targetDir}`);
  await cp(templateDir, targetDir, { recursive: true, errorOnExist: true, force: false });

  // Set the project name in package.json
  const pkgPath = path.join(targetDir, "package.json");
  let pkg;
  if (await exists(pkgPath)) {
    pkg = JSON.parse(await readFile(pkgPath, "utf8"));
  } else {
    pkg = { version: "0.1.0", private: true };
  }
  pkg.name = projectName;
  await writeFile(pkgPath, JSON.stringify(pkg, null, 2) + "\n", "utf8");

  console.log("Running npm install...");
  await run("npm", ["install"], targetDir);

  console.log("Initializing git repository...");
  await run("git", ["init"], targetDir);

  console.log(`Done. Project created at ${targetDir}`);
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
