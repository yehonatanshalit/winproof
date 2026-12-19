#!/usr/bin/env node

import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const templateDir = fileURLToPath(new URL("./templates/basic/", import.meta.url));

function run(command, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      stdio: "inherit",
      shell: false,
    });

    child.once("error", reject);
    child.once("close", (code, signal) => {
      if (code === 0) {
        resolve();
      } else {
        reject(
          new Error(
            `${command} ${args.join(" ")} failed ${signal ? `with signal ${signal}` : `with exit code ${code}`}`,
          ),
        );
      }
    });
  });
}

async function main() {
  const [name, ...extra] = process.argv.slice(2);

  if (
    !name ||
    extra.length > 0 ||
    name.length > 214 ||
    !/^[a-z0-9][a-z0-9._-]*$/.test(name) ||
    name === "node_modules" ||
    name === "favicon.ico"
  ) {
    throw new Error(
      "Usage: node create-app.mjs <project-name>\n" +
        "Use up to 214 lowercase letters, digits, dots, underscores, or hyphens; " +
        "start with a letter or digit.",
    );
  }

  const destination = path.resolve(process.cwd(), name);
  const packageJson = JSON.parse(await readFile(path.join(templateDir, "package.json"), "utf8"));
  packageJson.name = name;

  // Fail if the destination already exists; never overwrite an existing project.
  await mkdir(destination);
  await cp(templateDir, destination, {
    recursive: true,
    force: false,
    errorOnExist: true,
  });

  await writeFile(path.join(destination, "package.json"), `${JSON.stringify(packageJson, null, 2)}\n`, "utf8");

  await run("npm", ["install"], destination);
  await run("git", ["init"], destination);

  console.log(`Created ${name} at ${destination}`);
}

main().catch((error) => {
  console.error(`create-app: ${error.message}`);
  process.exitCode = 1;
});
