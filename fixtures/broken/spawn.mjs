import { spawnSync, execFileSync } from "node:child_process";
const r = spawnSync("npm", ["-v"]); console.log("spawnSync npm:", r.error ? r.error.code : "ok " + String(r.stdout).trim());
try { execFileSync("npx", ["-v"]); console.log("execFile npx ok"); } catch (e) { console.log("execFile npx:", e.code); }
const r2 = spawnSync("npm.cmd", ["-v"]); console.log("spawnSync npm.cmd:", r2.error ? r2.error.code : "ok");
