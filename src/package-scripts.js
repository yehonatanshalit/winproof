import { findPosixShell, SHELL_MESSAGES } from "./utils/shell.cjs";

export const RULE = "no-posix-npm-script";

const HINTS = {
  assignmentHint: "Use cross-env, or node --env-file.",
  quotesHint: 'Use escaped double quotes (\\").',
  variableHint: "Move this script to a Node.js file.",
};
const REPLACEMENTS = { rm: "rimraf or shx rm", cp: "shx cp or cpy-cli", mv: "shx mv", mkdir: "shx mkdir -p" };

// npm runs these where the package is installed, and not only for the people who work on it.
const INSTALL_SCRIPTS = new Set(["preinstall", "install", "postinstall"]);

/**
 * npm runs scripts with cmd.exe on Windows. Returns the scripts of a package.json that fail there:
 * `[{ name, line, column, message, developer }]`.
 */
export function checkPackageScripts(text) {
  let scripts;
  try {
    scripts = JSON.parse(text).scripts;
  } catch {
    return [];
  }
  if (!scripts || typeof scripts !== "object") return [];

  const problems = [];
  let positions;
  for (const [name, command] of Object.entries(scripts)) {
    if (typeof command !== "string") continue;
    const problem = findPosixShell(command);
    if (!problem) continue;
    const replacement = REPLACEMENTS[problem.kind === "mkdir" ? "mkdir" : problem.text];
    const message =
      problem.kind === "mkdir"
        ? `In cmd.exe 'mkdir -p' is an error or makes a folder named '-p'. Use ${replacement}.`
        : SHELL_MESSAGES[problem.kind]
            .replace("{{text}}", () => problem.text)
            .replace("{{hint}}", () => `Use ${replacement ?? "a Node.js script, or shx"} instead.`)
            .replace(/\{\{(\w+Hint)\}\}/, (_, key) => HINTS[key]);
    positions ??= scriptPositions(text);
    problems.push({ name, ...positions.get(name), message, developer: !INSTALL_SCRIPTS.has(name) });
  }
  return problems;
}

/**
 * Where each script's name is: a map to `{ line, column }`. The same text can also be a value, or a key of
 * another object. `text` is valid JSON.
 */
function scriptPositions(text) {
  const positions = new Map();
  const path = [];
  let name = null;
  for (const { 0: token, index } of text.matchAll(/"(?:[^"\\]|\\.)*"|[{}[\]]/g)) {
    if (token === "{" || token === "[") {
      path.push(name);
      name = null;
    } else if (token === "}" || token === "]") {
      path.pop();
      name = null;
    } else if (/^\s*:/.test(text.slice(index + token.length, index + token.length + 100))) {
      name = JSON.parse(token);
      if (path.length !== 2 || path[1] !== "scripts") continue;
      const before = text.slice(0, index).split("\n");
      positions.set(name, { line: before.length, column: before.at(-1).length + 1 });
    }
  }
  return positions;
}
