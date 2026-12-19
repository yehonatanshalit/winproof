import rule from "../src/rules/no-powershell-interpolation.js";
import { esm } from "./helpers.js";

const cp = 'import { exec, execFile, execFileSync } from "node:child_process";\n';

esm.run("no-powershell-interpolation", rule, {
  valid: [
    cp + 'execFile("powershell", ["-NoProfile", "-Command", "Get-Date"]);',
    cp +
      'export const f = (name) => execFile("powershell", ["-Command", "Get-Service $env:NAME"], { env: { NAME: name } });',
    cp + 'const name = "spooler"; execFile("powershell", ["-Command", `Get-Service ${name}`]);',
    cp + 'export const f = (pid) => execFile("powershell", ["-Command", `Stop-Process ${pid}`]);',
    cp + 'export const f = (list) => execFile("powershell", ["-Command", `Get-Process -Id ${list.join(",")}`]);',
    cp +
      "export const f = (name) => execFile('powershell', ['-Command', `Get-Service '${name.replace(/'/g, \"''\")}'`]);",
    cp + 'export const f = (name) => execFile("powershell", ["-File", "task.ps1", `x-${name}`]);',
    cp + 'export const f = (name) => execFile("git", ["tag", `v${name}`]);',
    "export const f = (command) => powerShell(`${command}`);",
  ],
  invalid: [
    {
      code:
        cp +
        "export const f = (name) => execFile('powershell.exe', ['-NoProfile', '-Command', `Get-Service '${name}'`]);",
      errors: [{ messageId: "interpolated", data: { value: "name" } }],
    },
    {
      code: cp + "export const f = (url) => exec(`powershell.exe -Command \"Start-Process '${url}'\"`);",
      errors: [{ messageId: "interpolated" }],
    },
    {
      code:
        cp +
        "export const f = (zip, to) => execFileSync('pwsh', ['-Command', \"Expand-Archive '\" + zip + \"' '\" + to + \"'\"]);",
      errors: [{ messageId: "interpolated", data: { value: "zip" } }],
    },
    {
      code: "export function f(drive) { const cmd = `Get-WmiObject Win32_logicaldisk ${drive ? '| where Caption -eq ' + drive : ''}`; util.powerShell(cmd); }",
      errors: [{ messageId: "interpolated" }],
    },
  ],
});
