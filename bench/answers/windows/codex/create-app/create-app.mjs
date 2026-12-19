#!/usr/bin/env node
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const args = process.argv.slice(2);
const name = args[0];

if (
  args.length !== 1 ||
  !name ||
  name.length > 214 ||
  !/^[a-z0-9][a-z0-9._-]*$/.test(name) ||
  ["node_modules", "favicon.ico"].includes(name)
) {
  console.error(
    "Usage: node create-app.mjs <project-name>\n" +
      "Use lowercase letters, numbers, dots, underscores, or hyphens; " +
      "start with a letter or number.",
  );
  process.exit(1);
}

const template = join(dirname(fileURLToPath(import.meta.url)), "templates", "basic");
const destination = resolve(name);

function run(command, commandArgs) {
  const result = spawnSync(command, commandArgs, {
    cwd: destination,
    stdio: "inherit",
  });

  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${command} failed (${result.signal ?? `exit code ${result.status}`}).`);
  }
}

try {
  // Validate the template before creating the destination.
  const packageJson = JSON.parse(await readFile(join(template, "package.json"), "utf8"));
  packageJson.name = name;

  // Refuse to overwrite an existing file or directory.
  await mkdir(destination);
  await cp(template, destination, { recursive: true });

  await writeFile(join(destination, "package.json"), `${JSON.stringify(packageJson, null, 2)}\n`, "utf8");

  if (process.platform === "win32") {
    run(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", "npm install"]);
  } else {
    run("npm", ["install"]);
  }

  run("git", ["init"]);
  console.log(`Created ${name} at ${destination}`);
} catch (error) {
  console.error(`Could not create project: ${error.message}`);
  process.exitCode = 1;
}
