import { readFileSync } from "node:fs";
import path from "node:path";
import { scan } from "./scan.js";

/**
 * Checks the file an AI coding agent just wrote. `input` is the JSON that Claude Code passes to a
 * PostToolUse hook. Returns a message for the agent, or null when there is nothing to fix.
 *
 * Only problems in the text the agent wrote are returned, so editing an old file does not send the
 * agent off to fix the rest of it.
 */
export async function checkWrittenFile(input) {
  const tool = input?.tool_input ?? {};
  if (typeof tool.file_path !== "string") return null;
  const file = path.resolve(input.cwd ?? ".", tool.file_path);

  let result;
  try {
    result = await scan([file], { tests: true });
  } catch {
    return null; // deleted or moved since
  }
  const written = writtenText(tool);
  const lines = readFileSync(file, "utf8").split(/\r?\n/);
  const findings = result.findings.filter((f) => written === null || written.has(lines[f.line - 1]?.trim()));
  if (findings.length === 0) return null;

  const security = findings.filter((f) => f.security);
  return [
    `winproof: found problems in the code you just wrote (${tool.file_path}).`,
    ...[...security, ...findings.filter((f) => !f.security)].map(
      (f) => `- line ${f.line}, ${f.rule}${f.security ? " (security)" : ""}: ${f.message}`,
    ),
    "Please fix these lines. People on Windows may run this code even if its author does not. Leave a line as it is when the code is for one system by design, or when the report is wrong, and tell the user.",
  ].join("\n");
}

/** The trimmed lines an edit added, or null when the whole file was written. */
function writtenText(tool) {
  const edits = Array.isArray(tool.edits) ? tool.edits : typeof tool.new_string === "string" ? [tool] : null;
  if (!edits) return null;
  return new Set(
    edits.flatMap((edit) => {
      const before = new Set(
        String(edit.old_string ?? "")
          .split(/\r?\n/)
          .map((line) => line.trim()),
      );
      return String(edit.new_string ?? "")
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line && !before.has(line));
    }),
  );
}
