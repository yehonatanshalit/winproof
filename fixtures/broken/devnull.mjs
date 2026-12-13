import { writeFileSync } from "node:fs";
try { writeFileSync("/dev/null", "x"); console.log("devnull ok"); } catch (e) { console.log("devnull FAIL", e.code); }
console.log("HOME:", process.env.HOME);
