import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";

const require = createRequire(import.meta.url);

// Resolve a package's bin entry to a JS file and run it with the current Node binary.
// This avoids shell and .cmd shim differences between macOS, Linux, and Windows.
function resolveBin(pkg, binName) {
  const pkgJsonPath = require.resolve(`${pkg}/package.json`);
  const pkgDir = path.dirname(pkgJsonPath);
  const pkgJson = JSON.parse(readFileSync(pkgJsonPath, "utf8"));
  const bin = typeof pkgJson.bin === "string" ? pkgJson.bin : pkgJson.bin?.[binName];
  if (!bin) {
    throw new Error(`Package "${pkg}" does not declare a bin named "${binName}"`);
  }
  return path.join(pkgDir, bin);
}

function runScript(script, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, ...args], {
      stdio: "inherit",
      cwd: process.cwd(),
    });
    child.on("error", reject);
    child.on("exit", (code, signal) => resolve({ code, signal }));
  });
}

const steps = [
  { label: "tsc", pkg: "typescript", bin: "tsc", args: [] },
  { label: "vite build", pkg: "vite", bin: "vite", args: ["build"] },
];

async function main() {
  for (const step of steps) {
    console.log(`\n> ${step.label}`);

    let script;
    try {
      script = resolveBin(step.pkg, step.bin);
    } catch (err) {
      console.error(`Build failed: ${err.message}`);
      return 1;
    }

    let result;
    try {
      result = await runScript(script, step.args);
    } catch (err) {
      console.error(`Build failed: could not start ${step.label}: ${err.message}`);
      return 1;
    }

    if (result.signal) {
      console.error(`Build failed: ${step.label} was terminated by signal ${result.signal}`);
      return 1;
    }

    if (result.code !== 0) {
      console.error(`Build failed: ${step.label} exited with code ${result.code}`);
      return result.code ?? 1;
    }
  }

  console.log("\nBuild succeeded.");
  return 0;
}

main()
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
