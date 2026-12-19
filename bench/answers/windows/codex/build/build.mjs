import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);

for (const [name, entry, args] of [
  ["typescript", "bin/tsc", []],
  ["vite", "bin/vite.js", ["build"]],
]) {
  try {
    const packageDir = dirname(require.resolve(`${name}/package.json`));
    const result = spawnSync(process.execPath, [join(packageDir, entry), ...args], {
      stdio: "inherit",
    });

    if (result.error) throw result.error;

    if (result.signal) {
      process.kill(process.pid, result.signal);
      process.exit(1);
    }

    if (result.status !== 0) {
      process.exit(result.status ?? 1);
    }
  } catch (error) {
    console.error(`Failed to run ${name}:`, error);
    process.exit(1);
  }
}
