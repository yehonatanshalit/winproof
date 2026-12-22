import { childProcessFunction, isAbsolutePath, isInsidePlatformCheck, resolveConst } from "../utils/ast.js";

const RUNNERS = new Set(["exec", "execSync"]);
const SPAWNERS = new Set(["spawn", "spawnSync", "execFile", "execFileSync"]);

/** @type {import("eslint").Rule.RuleModule} */
export default {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow paths without quotes in a command for the shell",
      recommended: true,
      url: "https://github.com/yehonatanshalit/winproof/blob/main/docs/rules/no-unquoted-path-in-command.md",
    },
    schema: [],
    messages: {
      command:
        "'{{path}}' has no quotes around it here, so the shell splits it at a space: Node is in 'C:\\Program Files' on Windows, and user folders are often 'C:\\Users\\First Last'. Use execFile() with an array of arguments, or put double quotes around it.",
      program:
        "With a shell '{{path}}' is split at a space: Node is in 'C:\\Program Files' on Windows. Leave out `shell`, which is not needed to start a program by its path.",
    },
  },
  create(context) {
    const sourceCode = context.sourceCode;

    return {
      CallExpression(node) {
        const fn = childProcessFunction(node.callee, sourceCode);
        const first = node.arguments[0];
        if (!fn || !first) return;
        if (RUNNERS.has(fn)) {
          const path = unquotedPath(textAndValues(resolveConst(first, sourceCode)));
          if (path) report(node, "command", path);
        } else if (SPAWNERS.has(fn) && hasShell(node) && isAbsolutePath(first, sourceCode)) {
          report(node, "program", first);
        }
      },
    };

    function report(node, messageId, path) {
      if (isInsidePlatformCheck(node, sourceCode)) return;
      const text = sourceCode.getText(path);
      context.report({ node, messageId, data: { path: text.length > 60 ? `${text.slice(0, 57)}...` : text } });
    }

    /** The first path in the command that is outside quotes. */
    function unquotedPath(parts) {
      let before = "";
      for (const part of parts) {
        if (typeof part === "string") {
          before += part;
          continue;
        }
        const isQuoted = isInsideQuotes(before);
        // cmd.exe takes everything after "cd" as one folder. \"${path}\" for another shell is quoted as well.
        const isFolder = /(?:^|[&|;(])\s*(?:cd|chdir|pushd)\s+(?:\/d\s+)?$/i.test(before);
        if (!isQuoted && !isFolder && isAbsolutePath(part, sourceCode)) return part;
        before += "x";
      }
      return null;
    }

    /** `a ${b} c` and "a " + b + " c" → ["a ", b, " c"] */
    function textAndValues(node) {
      if (node.type === "Literal") return [String(node.value)];
      if (node.type === "TemplateLiteral") {
        return node.quasis.flatMap((q, i) => [q.value.cooked ?? "", ...node.expressions.slice(i, i + 1)]);
      }
      if (node.type === "BinaryExpression" && node.operator === "+") {
        return [...textAndValues(node.left), ...textAndValues(node.right)];
      }
      // [process.execPath, script].join(" ")
      const isJoined =
        node.type === "CallExpression" &&
        node.callee.property?.name === "join" &&
        node.arguments[0]?.value === " " &&
        node.callee.object.type === "ArrayExpression";
      if (isJoined) return node.callee.object.elements.flatMap((e) => (e ? [...textAndValues(e), " "] : []));
      return [node];
    }
  },
};

function isInsideQuotes(text) {
  let quote = null;
  for (const c of text) {
    if (quote ? c === quote : c === '"' || c === "'" || c === "`") quote = quote ? null : c;
  }
  return quote !== null;
}

/** { shell: true }, written in the call. */
function hasShell(call) {
  const options = call.arguments.findLast((a) => a.type === "ObjectExpression");
  return Boolean(
    options?.properties.some(
      (p) => p.type === "Property" && (p.key.name ?? p.key.value) === "shell" && p.value.value === true,
    ),
  );
}
