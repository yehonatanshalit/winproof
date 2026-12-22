"use strict";
/**
 * Loaded into every Node process that `winproof run` starts, through NODE_OPTIONS. It looks at the calls
 * that work differently on Windows, writes down the ones that would fail there, and passes every call on
 * unchanged. Nothing is imported from outside Node, and an error in a check never reaches the program.
 */
const childProcess = require("node:child_process");
const fs = require("node:fs");
const { syncBuiltinESMExports } = require("node:module");
const net = require("node:net");
const path = require("node:path");
const { fileURLToPath } = require("node:url");
const { promisify } = require("node:util");
const { findPosixShell } = require("../utils/shell.cjs");
const { characterProblem } = require("../utils/names.cjs");

const LOG = process.env.WINPROOF_LOG;
const MAX_REPORTS = 500;
const { appendFileSync, openSync, readSync, closeSync, statSync, realpathSync } = fs;
const HERE = __filename;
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
  let stack;
  try {
    Error.stackTraceLimit = 40;
    stack = String(new Error().stack);
  } finally {
    // The formatter of the program can throw.
    Error.stackTraceLimit = stackTraceLimit;
  }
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

/** An option, without running a getter: the program would notice that it ran twice. */
function option(options, name) {
  for (let object = options; object && typeof object === "object"; object = Object.getPrototypeOf(object)) {
    const property = Object.getOwnPropertyDescriptor(object, name);
    if (property) return property.value;
  }
  return undefined;
}

function watchChildProcesses() {
  const withoutShell = ([command, second, third], fn) => {
    if (typeof command !== "string") return;
    const options = Array.isArray(second) ? third : second;
    if (option(options, "shell")) {
      const words = Array.isArray(second) ? second.filter((word) => typeof word === "string") : [];
      checkShell([command, ...words].join(" "), fn, options);
      return;
    }
    const problem = programProblem(command, options);
    if (problem) report(problem, fn, { command }, "caller");
  };
  for (const fn of ["spawn", "spawnSync", "execFile", "execFileSync"]) watch(childProcess, fn, withoutShell);
  for (const fn of ["exec", "execSync"]) {
    watch(childProcess, fn, ([command, options]) => {
      if (typeof command === "string") checkShell(command, fn, options);
    });
  }
}

function checkShell(command, fn, options) {
  // { shell: "/bin/bash" } asks for one shell by name.
  const shell = option(options, "shell");
  if (typeof shell === "string") {
    if (shell.startsWith("/")) report("missing-program", fn, { command: shell }, "caller");
    return;
  }
  const problem = findPosixShell(command);
  if (problem) report("shell", fn, { command: command.slice(0, 200), problem }, "caller");
}

/** Why Windows cannot start `command` without a shell: "batch", "shim", "js-file", "script", "missing-program", or null. */
function programProblem(command, options) {
  if (/\.(?:cmd|bat)$/i.test(command)) return "batch";
  if (/^\/(?:usr\/(?:local\/)?)?s?bin\//.test(command)) return "missing-program";
  const file = findProgram(command, options);
  if (!file) {
    // "bin/run", with a "#!" line and no extension
    const cwd = option(options, "cwd");
    const exact = path.resolve(typeof cwd === "string" ? cwd : ".", command);
    const isScript = /[\\/]/.test(command) && statSync(exact, { throwIfNoEntry: false })?.isFile();
    return isScript && startsWithShebang(exact) ? "script" : null;
  }
  if (process.platform === "win32") {
    if (/\.[cm]?js$/i.test(file)) return "js-file";
    return /\.(?:cmd|bat)$/i.test(file) ? "shim" : null;
  }
  const real = realpathSync(file);
  if (!startsWithShebang(real)) return null;
  // By its own name, "./cli.js", it stays what it is. npm, and what is in node_modules/.bin, becomes a .cmd file.
  if (/\.[cm]?js$/.test(command)) return "js-file";
  return /[\\/]node_modules[\\/]/.test(real) || /\.[cm]?js$/.test(real) ? "shim" : "script";
}

function findProgram(command, options) {
  const isFile = (file) => statSync(file, { throwIfNoEntry: false })?.isFile() ?? false;
  const extensions = process.platform === "win32" ? [".exe", ".com", ".cmd", ".bat"] : [""];
  const cwd = option(options, "cwd");
  const list = option(option(options, "env") ?? process.env, "PATH");
  const folders = /[\\/]/.test(command)
    ? [path.resolve(typeof cwd === "string" ? cwd : ".")]
    : (typeof list === "string" ? list : "").split(path.delimiter);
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
    const file = typeof where === "string" && !/^\d+$/.test(where) ? where : option(where, "path");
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
