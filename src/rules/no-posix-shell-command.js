import { childProcessFunction, isInsidePlatformCheck, resolveConst, staticString } from "../utils/ast.js";
import { commandHint, findPosixShell, POSIX_COMMANDS, SHELL_MESSAGES } from "../utils/shell.cjs";

const SHELL_RUNNERS = new Set(["exec", "execSync"]);
const SPAWNERS = new Set(["spawn", "spawnSync", "execFile", "execFileSync"]);

// These programs only exist on macOS or only on Linux. Code that starts one is about that system.
const ONE_SYSTEM_PROGRAMS = new Set(
  (
    "caffeinate codesign security spctl xcrun xcodebuild xcode-select xattr osascript sw_vers launchctl defaults plutil hdiutil " +
    "ditto sips pmset scutil networksetup dscl PlistBuddy pbcopy pbpaste systemctl journalctl loginctl gdbus ldd ldconfig"
  ).split(" "),
);

/** @type {import("eslint").Rule.RuleModule} */
export default {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow running commands and shell syntax that only exist on POSIX systems",
      recommended: true,
      url: "https://github.com/yehonatanshalit/winproof/blob/main/docs/rules/no-posix-shell-command.md",
    },
    schema: [],
    messages: SHELL_MESSAGES,
  },
  create(context) {
    const sourceCode = context.sourceCode;

    return {
      CallExpression(node) {
        const fn = childProcessFunction(node.callee, sourceCode);
        const first = node.arguments[0];
        if (!fn || !first || isInsidePlatformCheck(node, sourceCode)) return;
        if (usesOwnShell(node.arguments.slice(1))) return;

        if (SHELL_RUNNERS.has(fn)) {
          const command = commandText(resolveConst(first, sourceCode));
          // Only Linux has /proc: this code is not meant for Windows.
          const problem = command && !/(?:^|[\s'"])\/proc\//.test(command) && findPosixShell(command);
          if (problem) report(node, problem);
        } else if (SPAWNERS.has(fn)) {
          const command = staticString(resolveConst(first, sourceCode));
          if (command === null || ONE_SYSTEM_PROGRAMS.has(command.split("/").at(-1))) return;
          if (POSIX_COMMANDS.has(command) || /^\/(usr\/(local\/)?)?s?bin\//.test(command)) {
            report(node, { kind: "command", text: command });
          }
        }
      },
    };

    function report(node, { kind, text }) {
      context.report({
        node,
        messageId: kind,
        data: {
          text,
          hint: commandHint(text),
          assignmentHint: "Pass the variable in the env option instead.",
          quotesHint: "Use execFile() with an argument array, or double quotes.",
          variableHint: "Put the value in the string with JavaScript.",
        },
      });
    }
  },
};

/** The command with `\0` for each part that is not known, or null. */
function commandText(node) {
  const value = staticString(node);
  if (value !== null) return value;
  if (node.type === "TemplateLiteral") return node.quasis.map((q) => q.value.cooked).join("\0");
  if (node.type === "BinaryExpression" && node.operator === "+") {
    return (commandText(node.left) ?? "\0") + (commandText(node.right) ?? "\0");
  }
  return null;
}

/** { shell: "/bin/bash" }: the author picked a shell, so the command is meant for it. */
function usesOwnShell(rest) {
  const options = rest.find((a) => a.type === "ObjectExpression");
  return Boolean(
    options?.properties.some(
      (p) => p.type === "Property" && propertyKey(p) === "shell" && typeof p.value.value === "string",
    ),
  );
}

function propertyKey(property) {
  return property.key.type === "Identifier" ? property.key.name : property.key.value;
}
