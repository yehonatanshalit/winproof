"use strict";
// CommonJS, because the preload of `winproof run` uses it in every version of Node.

/** Finds what cmd.exe, the shell behind exec() and npm scripts on Windows, cannot run in a command. */

// Not on PATH in Windows, also not with Git for Windows in its default setup.
const POSIX_COMMANDS = new Set(
  (
    "rm cp mv ln cat touch ls pwd chmod chown grep egrep sed awk head tail cut tr wc tee xargs which uname " +
    "kill killall pkill pgrep ps lsof open xdg-open pbcopy pbpaste xclip export source command test true false " +
    "sleep dirname basename realpath readlink mktemp nohup sudo env printf seq du df stty tput unlink sh zsh"
  ).split(" "),
);

/**
 * Splits a command at `&&`, `||`, `;`, `|` and `&` outside quotes.
 * Returns the trimmed parts; `\0` in the input stands for an unknown value.
 */
function splitCommands(command) {
  const parts = [];
  let current = "";
  let quote = null;
  for (let i = 0; i < command.length; i++) {
    const c = command[i];
    if (quote) {
      if (c === quote) quote = null;
      current += c;
    } else if (c === '"' || c === "'" || c === "`") {
      quote = c;
      current += c;
    } else if (c === "&" && (command[i - 1] === ">" || command[i + 1] === ">")) {
      current += c; // 2>&1, &>file
    } else if (c === ";" || c === "|" || c === "&" || c === "\n") {
      parts.push(current.trim());
      current = "";
    } else {
      current += c;
    }
  }
  parts.push(current.trim());
  return parts.filter(Boolean);
}

/**
 * The first thing in `command` that fails in cmd.exe:
 * `{ kind: "command" | "assignment" | "mkdir" | "script" | "quotes" | "variable", text }`, or null.
 */
function findPosixShell(command) {
  for (const part of splitCommands(command)) {
    const words = part.split(/\s+/);
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(words[0])) return { kind: "assignment", text: words[0] };
    const name = words[0].replace(/^\(+/, "");
    if (POSIX_COMMANDS.has(name)) return { kind: "command", text: name };
    if (name === "mkdir" && words.includes("-p")) return { kind: "mkdir", text: "mkdir -p" };
    if (/^\.{1,2}\/.*\.(sh|bash)$/.test(name)) return { kind: "script", text: name };
  }
  // cmd.exe passes single quotes on as ordinary characters and splits at the spaces inside them.
  const quoted = /(?:^|[\s=])'([^']*)'(?=\s|$)/.exec(command.replace(/"[^"]*"/g, '""'));
  if (quoted) return { kind: "quotes", text: `'${quoted[1].replaceAll("\0", "...")}'` };
  // $HOME and $(git rev-parse HEAD) are passed on as they are, without an error.
  if (!/^(powershell|pwsh|bash|docker|ssh)\b/i.test(command.trim())) {
    const variable = /(?:^|[^\\$])(\$(?:\{[A-Za-z_]\w*[^}]*\}|[A-Za-z_]\w*|\([^()]*\)))/.exec(command);
    if (variable) return { kind: "variable", text: variable[1].replaceAll("\0", "...") };
  }
  return null;
}

/** One sentence for each kind of problem, shared by the rule and the package.json check. */
const SHELL_MESSAGES = {
  command: "Windows has no '{{text}}' command. {{hint}}",
  assignment: "cmd.exe cannot run '{{text}}...' before a command. {{assignmentHint}}",
  mkdir: "In cmd.exe 'mkdir -p' is an error or makes a folder named '-p'. Use fs.mkdirSync(dir, { recursive: true }).",
  script:
    "Windows cannot run the shell script '{{text}}'. Write it in Node.js, or run it with bash where that is installed.",
  quotes:
    "cmd.exe does not treat single quotes as quotes, so {{text}} is split at its spaces or passed with the quotes. {{quotesHint}}",
  variable: "cmd.exe does not expand {{text}}, so the command gets that text as it is. {{variableHint}}",
};

/** What to use instead of a POSIX command. */
function commandHint(command) {
  if (command === "which" || command === "command") return "Use 'where' there, or the which package.";
  if (command === "open" || command === "xdg-open") return "Use the open package, or 'start' through cmd there.";
  if (command === "rm" || command === "unlink") return "Use fs.rmSync(path, { recursive: true, force: true }).";
  if (command === "cp") return "Use fs.cpSync(from, to, { recursive: true }).";
  if (command === "mv") return "Use fs.renameSync(from, to).";
  if (command === "cat" || command === "head" || command === "tail") return "Read the file with fs.readFileSync().";
  if (command === "touch") return 'Use fs.writeFileSync(path, "", { flag: "a" }).';
  if (/^(kill|pkill|killall)$/.test(command)) return "Use process.kill(pid), or 'taskkill' there.";
  if (/^(lsof|ps|pgrep)$/.test(command)) return "Use 'netstat -ano' or 'tasklist' there.";
  return 'Do this in Node.js, or add a branch for process.platform === "win32".';
}

module.exports = { POSIX_COMMANDS, splitCommands, findPosixShell, SHELL_MESSAGES, commandHint };
