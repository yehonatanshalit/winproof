/**
 * Loaded into every Node process that `winproof run` starts, through NODE_OPTIONS. It looks at the calls
 * that work differently on Windows, writes down the ones that would fail there, and passes every call on
 * unchanged. Nothing is imported from outside Node, and an error in a check never reaches the program.
 */
import childProcess from "node:child_process";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { findPosixShell } from "../utils/shell.js";
import { characterProblem } from "../utils/names.js";

const LOG = process.env.WINPROOF_LOG;
const MAX_REPORTS = 500;
const { appendFileSync, openSync, readSync, closeSync, statSync, realpathSync } = fs;
const HERE = fileURLToPath(import.meta.url);
const seen = new Set();

if (LOG) {
  for (const start of [watchChildProcesses, watchFileNames, watchSockets, watchProcess, syncBuiltinESMExports]) {
    try {
      start();
    } catch {
      // A part that this version of Node does not have. The program runs on without that check.
    }
  }
}

/** Replaces object[name] by a function that calls `check` first and behaves the same in every other way. */
function watch(object, name, check) {
  const original = object?.[name];
  if (typeof original !== "function") return;
  function watched(...args) {
    try {
      check(args, name);
    } catch {
      // The program must not notice the check.
    }
    return new.target ? Reflect.construct(original, args, new.target) : Reflect.apply(original, this, args);
  }
  const properties = Object.getOwnPropertyDescriptors(original);
  // promisify(exec) does not call exec, but a function that belongs to it.
  const asPromise = original[promisify.custom];
  if (typeof asPromise === "function") {
    const holder = { asPromise };
    watch(holder, "asPromise", (args) => check(args, name));
    properties[promisify.custom] = { value: holder.asPromise, configurable: true };
  }
  Object.defineProperties(watched, properties);
  object[name] = watched;
}

/** @param {"caller" | "project"} blame whose code to name: the direct caller, or the first file that is not a dependency */
function report(kind, fn, data, blame) {
  if (seen.size >= MAX_REPORTS) return;
  const place = findPlace(blame);
  if (!place) return;
  const key = `${kind} ${place.file}:${place.line}`;
  if (seen.has(key)) return;
  seen.add(key);
  appendFileSync(LOG, `${JSON.stringify({ kind, fn, ...data, ...place })}\n`);
}

function findPlace(blame) {
  const { stackTraceLimit } = Error;
  Error.stackTraceLimit = 40;
  const stack = String(new Error().stack);
  Error.stackTraceLimit = stackTraceLimit;
  for (const line of stack.split("\n").slice(1)) {
    const found = /(?:\(|at (?:async )?)((?:file:\/\/|\/|[A-Za-z]:[\\/]).*?)(?:\?[^:]*)?:(\d+):(\d+)\)?$/.exec(line);
    if (!found) continue;
    const file = found[1].startsWith("file://") ? fileURLToPath(found[1]) : found[1];
    if (file === HERE) continue;
    if (/[\\/]node_modules[\\/]/.test(file)) {
      if (blame === "caller") return null;
      continue;
    }
    return { file, line: Number(found[2]), column: Number(found[3]) };
  }
  return null;
}

function watchChildProcesses() {
  const withoutShell = ([command, second, third], fn) => {
    if (typeof command !== "string") return;
    const options = (Array.isArray(second) ? third : second) ?? {};
    if (options.shell) {
      checkShell(Array.isArray(second) ? [command, ...second].join(" ") : command, fn, options);
      return;
    }
    const problem = programProblem(command, options);
    if (problem) report(problem, fn, { command }, "caller");
  };
  for (const fn of ["spawn", "spawnSync", "execFile", "execFileSync"]) watch(childProcess, fn, withoutShell);
  for (const fn of ["exec", "execSync"]) {
    watch(childProcess, fn, ([command, options]) => {
      if (typeof command === "string") checkShell(command, fn, options ?? {});
    });
  }
}

function checkShell(command, fn, options) {
  // { shell: "/bin/bash" } asks for one shell by name.
  if (typeof options.shell === "string") {
    if (options.shell.startsWith("/")) report("missing-program", fn, { command: options.shell }, "caller");
    return;
  }
  const problem = findPosixShell(command);
  if (problem) report("shell", fn, { command: command.slice(0, 200), problem }, "caller");
}

/** Why Windows cannot start `command` without a shell: "batch", "shim", "script", "missing-program", or null. */
function programProblem(command, options) {
  if (/\.(?:cmd|bat)$/i.test(command)) return "batch";
  if (/^\/(?:usr\/(?:local\/)?)?s?bin\//.test(command)) return "missing-program";
  const file = findProgram(command, options);
  if (!file) return null;
  if (process.platform === "win32") return /\.(?:cmd|bat)$/i.test(file) ? "shim" : null;
  const real = realpathSync(file);
  if (!startsWithShebang(real)) return null;
  // npm, and everything in node_modules/.bin, becomes a .cmd file there.
  return /[\\/]node_modules[\\/]/.test(real) || /\.[cm]?js$/.test(real) ? "shim" : "script";
}

function findProgram(command, options) {
  const isFile = (file) => statSync(file, { throwIfNoEntry: false })?.isFile() ?? false;
  const extensions = process.platform === "win32" ? [".exe", ".com", ".cmd", ".bat"] : [""];
  const folders = /[\\/]/.test(command)
    ? [path.resolve(String(options.cwd ?? "."))]
    : String((options.env ?? process.env).PATH ?? "").split(path.delimiter);
  for (const folder of folders) {
    for (const extension of extensions) {
      const file = path.resolve(folder, command) + (path.extname(command) ? "" : extension);
      if (isFile(file)) return file;
    }
  }
  return null;
}

function startsWithShebang(file) {
  const handle = openSync(file, "r");
  try {
    const start = Buffer.alloc(2);
    readSync(handle, start, 0, 2, 0);
    return start.toString("latin1") === "#!";
  } finally {
    closeSync(handle);
  }
}

function watchFileNames() {
  const name = (position) => (args, fn) => {
    const file = args[position] instanceof URL ? fileURLToPath(args[position]) : args[position];
    if (typeof file !== "string") return;
    // Folders above the project are the user's own.
    const inside = path.relative(process.cwd(), path.resolve(file));
    const parts = inside.startsWith("..") ? [path.basename(file)] : inside.split(path.sep);
    for (const part of parts) {
      const problem = characterProblem(part);
      if (problem) return report("file-name", fn, { name: part, problem }, "project");
    }
  };
  const writes = (args, fn) => {
    const flags = args[1];
    if (typeof flags === "string" ? /[wa]/.test(flags) : Number.isInteger(flags) && (flags & 3) !== 0)
      name(0)(args, fn);
  };
  for (const api of [fs, fs.promises]) {
    const sync = api === fs ? ["", "Sync"] : [""];
    for (const end of sync) {
      for (const fn of ["writeFile", "appendFile", "mkdir"]) watch(api, fn + end, name(0));
      for (const fn of ["rename", "copyFile", "cp", "link"]) watch(api, fn + end, name(1));
      watch(api, `symlink${end}`, (args, fn) => {
        name(1)(args, fn);
        if (args[2] !== "junction") report("symlink", fn, {}, "caller");
      });
      watch(api, `open${end}`, writes);
    }
  }
  watch(fs, "createWriteStream", name(0));
}

function watchSockets() {
  watch(net.Server.prototype, "listen", ([where]) => {
    const file = typeof where === "string" && !/^\d+$/.test(where) ? where : where?.path;
    if (typeof file === "string" && !/^[\\/]{2}[.?][\\/]pipe[\\/]/i.test(file)) {
      report("socket", "listen", { name: file }, "caller");
    }
  });
}

function watchProcess() {
  watch(process, "kill", ([pid], fn) => {
    if (Number(pid) < 0) report("process-group", fn, {}, "caller");
  });
  for (const fn of ["getuid", "geteuid", "getgid", "getegid", "getgroups"]) {
    watch(process, fn, () => report("posix-process", fn, {}, "caller"));
  }
}
