import { readFileSync } from "node:fs";
const p = new URL("./guard.mjs", import.meta.url).pathname;
try { readFileSync(p); console.log("pathname OK", p); } catch (e) { console.log("pathname FAIL", e.code, p); }
