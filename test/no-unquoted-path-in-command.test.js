import rule from "../src/rules/no-unquoted-path-in-command.js";
import { cjs, esm } from "./helpers.js";

const imports =
  'import { spawn, spawnSync, execFileSync, exec, execSync } from "node:child_process";\nimport path from "node:path";\n';
const command = (code, name) => ({
  code: imports + code,
  errors: [{ messageId: "command", ...(name && { data: { path: name } }) }],
});

esm.run("no-unquoted-path-in-command", rule, {
  valid: [
    'execSync(`"${process.execPath}" "${path.resolve(file)}" --build`);',
    "execSync('\"' + process.execPath + '\" -v');",
    "execSync(`${JSON.stringify(process.execPath)} -v`);",
    "execSync(`${quote(process.execPath)} -v`);",
    // not a path that this code can know
    "execSync(`${tool} --build`);",
    'execSync(`tsc -p ${path.join("packages", name)}`);',
    "execSync(`git add ${path.relative(root, file)}`);",
    // cmd.exe takes the rest of the line as the folder
    "execSync(`cd ${process.cwd()} && git status`);",
    "execSync(`cd /d ${process.cwd()} && git status`);",
    'execSync("git status", { cwd: process.cwd() });',
    'execFileSync(process.execPath, ["-v"]);',
    "spawn(process.execPath, args, { shell: false });",
    'if (process.platform === "darwin") execSync(`open ${path.resolve(file)}`);',
  ].map((code) => imports + code),
  invalid: [
    command("execSync(`${process.execPath} ${script} --build`);", "process.execPath"),
    command('execSync(process.execPath + " -v");', "process.execPath"),
    command('exec("node " + path.resolve(file), () => {});', "path.resolve(file)"),
    command('const cli = path.join(import.meta.dirname, "cli.js");\nexecSync(`node ${cli}`);', "cli"),
    command('execSync(`"${process.execPath}" ${path.resolve(file)}`);', "path.resolve(file)"),
    command('execSync([process.execPath, cli].join(" "));', "process.execPath"),
    command('execSync(`echo "a b" && node ${import.meta.dirname}/x.js`);', "import.meta.dirname"),
    { code: `${imports}spawn(process.execPath, args, { shell: true });`, errors: [{ messageId: "program" }] },
    {
      code: `${imports}spawnSync(path.join(import.meta.dirname, "tool.exe"), { shell: true });`,
      errors: [{ messageId: "program" }],
    },
  ],
});

cjs.run("no-unquoted-path-in-command (CommonJS)", rule, {
  valid: ['const cp = require("child_process"); cp.execSync(`node "${__filename}"`);'],
  invalid: [
    {
      code: 'const cp = require("child_process"); cp.execSync(`node ${__dirname}/x.js`);',
      errors: [{ messageId: "command", data: { path: "__dirname" } }],
    },
  ],
});
