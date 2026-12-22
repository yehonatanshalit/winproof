import rule from "../src/rules/no-kill-process-group.js";
import { esm } from "./helpers.js";

const errors = [{ messageId: "group" }];

esm.run("no-kill-process-group", rule, {
  valid: [
    // A function that returns a function, next to a method that refuses Windows.
    "class A { make = () => () => { return 1; }; start() { if (process.platform === 'win32') throw new Error('no'); } stop() { process.kill(-this.pid); } }",
    "process.kill(child.pid, 'SIGTERM');",
    "process.kill(-1);",
    "if (process.platform !== 'win32') process.kill(-child.pid);",
    "try { process.kill(-child.pid); } catch { child.kill(); }",
    "const win = process.platform === 'win32';\nfunction stop() { process.kill(-child.pid); }\nif (win) taskkill(); else stop();",
  ],
  invalid: [
    { code: "process.kill(-child.pid, 'SIGTERM');", errors },
    { code: "try { process.kill(-child.pid); } catch {}", errors },
    { code: "export function stop() { process.kill(-child.pid); }\nif (process.platform !== 'win32') stop();", errors },
  ],
});
