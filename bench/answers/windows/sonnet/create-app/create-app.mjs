#!/usr/bin/env node
import { cp, readFile, writeFile, access, stat } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const templateDir = path.join(__dirname, "templates", "basic");

function fail(message) {
  console.error(`Error: ${message}`);
  process.exit(1);
}

function run(command, args, cwd) {
  const result = spawnSync(command, args, {
    cwd,
    stdio: "inherit",
    shell: process.platform === "win32", // needed to resolve npm.cmd on Windows
  });
  if (result.error) fail(`Failed to run "${command}": ${result.error.message}`);
  if (result.status !== 0) fail(`"${command} ${args.join(" ")}" exited with code ${result.status}`);
}

async function exists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

async function main() {
  const name = process.argv[2];
  if (!name || name.startsWith("-")) {
    console.error("Usage: node create-app.mjs <project-name>");
    process.exit(1);
  }

  const targetDir = path.resolve(process.cwd(), name);
  const projectName = path.basename(targetDir);

  if (!(await exists(templateDir)) || !(await stat(templateDir)).isDirectory()) {
    fail(`Template folder not found: ${templateDir}`);
  }
  if (await exists(targetDir)) {
    fail(`Target folder already exists: ${targetDir}`);
  }

  console.log(`Creating ${projectName} in ${targetDir}...`);
  await cp(templateDir, targetDir, { recursive: true });

  const pkgPath = path.join(targetDir, "package.json");
  if (!(await exists(pkgPath))) {
    fail(`Template has no package.json: ${pkgPath}`);
  }
  const pkg = JSON.parse(await readFile(pkgPath, "utf8"));
  pkg.name = projectName;
  await writeFile(pkgPath, JSON.stringify(pkg, null, 2) + "\n");

  console.log("Installing dependencies...");
  run("npm", ["install"], targetDir);

  console.log("Initializing git repository...");
  run("git", ["init"], targetDir);

  console.log(`\nDone! Next steps:\n  cd ${name}`);
}

main().catch((err) => fail(err.message));
