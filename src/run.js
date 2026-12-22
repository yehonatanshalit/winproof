import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Linter } from "eslint";
import spawn from "cross-spawn";
import { eslintConfig } from "./eslint-config.js";
import { commandHint, SHELL_MESSAGES } from "./utils/shell.cjs";
import { isInsidePlatformCheck, propertyName } from "./utils/ast.js";

// --require and not --import: every version of Node knows it, and it does not change when the program starts.
const PRELOAD = fileURLToPath(new URL("./runtime/preload.cjs", import.meta.url)).replaceAll("\\", "/");

/**
 * Runs a command and watches what its Node processes do. `onFinding` is called while the command runs.
 *
 * @param {string[]} command the program and its arguments
 * @param {(finding: object) => void} onFinding
 * @returns {Promise<{ findings: object[], handled: number, code: number }>} `handled` counts calls in code
 *   that already treats Windows in its own way, `code` is the exit code of the command
 */
export async function run(command, onFinding = () => {}) {
  const folder = mkdtempSync(path.join(os.tmpdir(), "winproof-"));
  const log = path.join(folder, "calls.jsonl");
  writeFileSync(log, "");
  const findings = new Map();
  let read = 0;
  let handled = 0;

  const collect = async () => {
    const lines = readFileSync(log, "utf8").split("\n");
    // The last piece is empty, or a line that is being written.
    for (const line of lines.slice(read, -1)) {
      read++;
      const call = JSON.parse(line);
      const key = `${call.kind} ${call.file}:${call.line}`;
      if (findings.has(key)) continue;
      const finding = describe(call);
      if (await isHandled(call)) {
        findings.set(key, null);
        handled++;
        continue;
      }
      findings.set(key, finding);
      onFinding(finding);
    }
  };

  try {
    const env = {
      ...process.env,
      WINPROOF_LOG: log,
      NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --require "${PRELOAD}"`.trim(),
    };
    const child = spawn(command[0], command.slice(1), { stdio: "inherit", env });
    const ended = new Promise((resolve, reject) => {
      child.on("error", reject);
      child.on("close", (code, signal) => resolve(code ?? 128 + (os.constants.signals[signal] ?? 0)));
    });
    // Ctrl+C also reaches the command. Wait for it to end and then report.
    const ignore = () => {};
    process.on("SIGINT", ignore);
    let busy = Promise.resolve();
    const timer = setInterval(() => (busy = busy.then(collect)), 300);
    let code;
    try {
      code = await ended;
    } finally {
      clearInterval(timer);
      process.off("SIGINT", ignore);
    }
    await busy;
    await collect();
    return { findings: [...findings.values()].filter(Boolean), handled, code };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

const MESSAGES = {
  batch: ({ fn, command }) =>
    `Node refuses to ${fn}() '${command}' without a shell (EINVAL). Use the cross-spawn package (7.1.1 or later).`,
  shim: ({ fn, command }) =>
    `'${command}' is a script here. On Windows it is a .cmd file, and ${fn}() fails with ENOENT. Use the cross-spawn package (7.1.1 or later), or run its JavaScript file with process.execPath.`,
  "js-file": ({ fn, command }) =>
    `Windows does not read the '#!' line of '${command}', so ${fn}() fails with EFTYPE. Start Node with it: ${fn}(process.execPath, [file, ...args]).`,
  script: ({ command }) =>
    `'${command}' is a script that starts with '#!', which Windows does not read. Start it with its interpreter, or write it in Node.js.`,
  "missing-program": ({ command }) => `'${command}' does not exist on Windows.`,
  shell: ({ problem: { kind, text } }) =>
    SHELL_MESSAGES[kind]
      .replace("{{text}}", text)
      .replace("{{hint}}", commandHint(text))
      .replace("{{assignmentHint}}", "Pass the variable in the env option.")
      .replace("{{quotesHint}}", "Use execFile() with an argument array, or double quotes.")
      .replace("{{variableHint}}", "Put the value into the command in JavaScript."),
  "file-name": ({ name, problem }) => `Windows cannot have a file or folder named '${name}': ${problem}.`,
  symlink: ({ fn }) =>
    `${fn}() fails with EPERM for ordinary users on Windows. For a folder pass 'junction' as the type, for a file copy it when linking fails.`,
  socket: ({ name }) => `Windows cannot listen on '${name}' (EACCES). Use '\\\\.\\pipe\\<name>' there.`,
  "process-group": () => "Windows has no process groups: kill() with a negative pid throws ESRCH.",
  "posix-process": ({ fn }) =>
    `process.${fn} does not exist on Windows, so this throws a TypeError. Use process.${fn}?.().`,
};

function describe(call) {
  const file = path.relative(process.cwd(), call.file).split(path.sep).join("/");
  return { file, line: call.line, column: call.column, kind: call.kind, message: MESSAGES[call.kind](call) };
}

const parsed = new Map();

/**
 * This system's side of `process.platform === "win32" ? ... : ...` runs here and not on Windows. So look at
 * the code of the call: is it behind a check for the platform, or in a try block?
 */
async function isHandled(call) {
  if (!parsed.has(call.file)) parsed.set(call.file, await parse(call.file));
  const sourceCode = parsed.get(call.file);
  if (!sourceCode) return false;
  const calls = [];
  visit(sourceCode.ast, sourceCode.visitorKeys, (node) => {
    if (node.type !== "CallExpression") return;
    if (node.loc.start.line <= call.line && call.line <= node.loc.end.line) calls.push(node);
  });
  // The innermost calls come last. A function that was renamed or promisified has another name.
  const named = calls.filter((node) => (propertyName(node.callee) ?? node.callee.name) === call.fn);
  const node = named.at(-1) ?? calls.at(-1);
  if (!node) return false;
  if (call.kind === "batch") return false;
  if (isInsidePlatformCheck(node, sourceCode)) return true;
  if (call.kind === "posix-process") return isOptional(node, sourceCode);
  return call.kind === "symlink" && sourceCode.getAncestors(node).some((a) => a.type === "TryStatement" && a.handler);
}

/** process.getuid?.(), and process.getuid in the condition around it. */
function isOptional(node, sourceCode) {
  if (node.optional) return true;
  const name = `process.${propertyName(node.callee)}`;
  return sourceCode.getAncestors(node).some((a) => {
    const test = a.type === "LogicalExpression" ? a.left : a.test;
    return (
      test &&
      sourceCode.getText(test).includes(name) &&
      !(test.range[0] <= node.range[0] && node.range[1] <= test.range[1])
    );
  });
}

async function parse(file) {
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return null;
  }
  const typescript = /\.(?:[cm]?ts|tsx)$/.test(file);
  for (const sourceType of ["module", "commonjs"]) {
    const linter = new Linter();
    const config = await eslintConfig({ sourceType, typescript });
    const messages = linter.verify(
      text,
      config.map((c) => ({ ...c, rules: {} })),
      { filename: `file${path.extname(file)}` },
    );
    if (!messages.some((m) => m.fatal)) return linter.getSourceCode();
  }
  return null;
}

function visit(node, keys, enter) {
  enter(node);
  for (const key of keys[node.type] ?? []) {
    const child = node[key];
    if (Array.isArray(child)) child.forEach((c) => c && visit(c, keys, enter));
    else if (child) visit(child, keys, enter);
  }
}
