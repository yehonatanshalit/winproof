import { findPosixShell, SHELL_MESSAGES } from "./utils/shell.cjs";

export const RULE = "no-posix-npm-script";

const HINTS = {
  assignmentHint: "Use cross-env, or node --env-file.",
  quotesHint: 'Use escaped double quotes (\\").',
  variableHint: "Move this script to a Node.js file.",
};
const REPLACEMENTS = { rm: "rimraf or shx rm", cp: "shx cp or cpy-cli", mv: "shx mv", mkdir: "shx mkdir -p" };

/**
 * npm runs scripts with cmd.exe on Windows. Returns the scripts of a package.json that fail there:
 * `[{ name, line, column, message }]`.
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
    problems.push({ name, ...position(text, name), message });
  }
  return problems;
}

/** One finding for a whole package.json, at its first script that fails. */
export function summarizeScripts(problems) {
  const [first, ...rest] = problems;
  const { line, column } = first;
  const others = rest.map((p) => p.name);
  const shown = others.slice(0, 5).join(", ") + (others.length > 5 ? ` and ${others.length - 5} more` : "");
  return {
    line,
    column,
    message: `npm run ${first.name}: ${first.message}${others.length > 0 ? ` Also: ${shown}.` : ""}`,
  };
}

/** Line and column of a script's key inside the "scripts" object. */
function position(text, name) {
  const start = Math.max(text.search(/"scripts"\s*:/), 0);
  const found = text.indexOf(`${JSON.stringify(name)}`, start + '"scripts"'.length);
  const before = text.slice(0, Math.max(found, 0)).split("\n");
  return { line: before.length, column: before[before.length - 1].length + 1 };
}
