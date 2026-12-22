import {
  childProcessFunction,
  isInsidePlatformCheck,
  parameterCalls,
  pathFunction,
  propertyName,
  resolveConst,
  staticString,
} from "../utils/ast.js";

const SPAWNERS = new Set(["spawn", "spawnSync", "execFile", "execFileSync"]);
// Without spaces: "node build.js" is a command line for a shell.
const SCRIPT = /^\S*[^\s\\/]\.(?:([cm]?js)|sh|bash|zsh|py|rb|pl)$/;

/** @type {import("eslint").Rule.RuleModule} */
export default {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow starting a script file as if it were a program",
      recommended: true,
      url: "https://github.com/yehonatanshalit/winproof/blob/main/docs/rules/no-spawn-script-file.md",
    },
    schema: [],
    messages: {
      node: "Windows does not read the '#!' line of a file, so {{fn}}() of a .js file fails with EFTYPE (UNKNOWN in older versions of Node). Start Node with it: {{fn}}(process.execPath, [file, ...args]).",
      script:
        "Windows does not read the '#!' line of a file, so {{fn}}() of '{{file}}' fails with EFTYPE (UNKNOWN in older versions of Node). Start its interpreter with the file as the first argument, or write it in Node.js.",
    },
  },
  create(context) {
    const sourceCode = context.sourceCode;

    return {
      CallExpression(node) {
        const fn = childProcessFunction(node.callee, sourceCode);
        if (!fn || !SPAWNERS.has(fn) || node.arguments.length === 0 || usesOwnShell(node)) return;
        const command = resolveConst(node.arguments[0], sourceCode);
        if (command.type !== "Identifier") {
          check(node, command, fn);
          return;
        }
        // function run(file, args) { spawn(file, args) }  ...  run("./cli.js", ["build"])
        const wrapper = parameterCalls(command, sourceCode);
        if (!wrapper || isInsidePlatformCheck(node, sourceCode)) return;
        for (const call of wrapper.calls) {
          if (call.arguments.slice(0, wrapper.index + 1).some((a) => a.type === "SpreadElement")) continue;
          check(call, resolveConst(call.arguments[wrapper.index], sourceCode), fn);
        }
      },
    };

    function check(node, command, fn) {
      const file = command && lastText(command);
      const match = file && SCRIPT.exec(file);
      if (!match || isInsidePlatformCheck(node, sourceCode)) return;
      context.report({
        node,
        messageId: match[1] ? "node" : "script",
        data: { fn, file: file.split(/[\\/]/).pop() },
      });
    }

    /** The known text at the end of a path: "x.js" for path.join(dir, "x.js"), `${dir}/x.js` and new URL("x.js", base). */
    function lastText(node) {
      node = resolveConst(node, sourceCode);
      if (!node) return null;
      const text = staticString(node);
      if (text !== null) return text;
      // The whole text of `${node} ${dir}/x.js`, for its space.
      if (node.type === "TemplateLiteral") return node.quasis.map((q) => q.value.cooked).join("/");
      if (node.type === "BinaryExpression" && node.operator === "+") {
        return `${lastText(node.left) ?? ""}${lastText(node.right) ?? ""}`;
      }
      if (node.type === "NewExpression") return node.callee.name === "URL" ? lastText(node.arguments[0]) : null;
      if (node.type !== "CallExpression") return null;
      const fn = pathFunction(node, sourceCode);
      if (fn) return ["join", "resolve", "normalize"].includes(fn) ? lastText(node.arguments.at(-1)) : null;
      const name = node.callee.type === "Identifier" ? node.callee.name : propertyName(node.callee);
      const isResolve = name === "resolve" && node.callee.object?.name === "require";
      return name === "fileURLToPath" || isResolve ? lastText(node.arguments[0]) : null;
    }
  },
};

/** { shell: "bash" }: that shell reads the "#!" line. cmd.exe does not, so `shell: true` changes nothing. */
function usesOwnShell(call) {
  const options = call.arguments.findLast((a) => a.type === "ObjectExpression");
  const shell = options?.properties.find((p) => p.type === "Property" && (p.key.name ?? p.key.value) === "shell");
  return shell !== undefined && typeof shell.value.value !== "boolean";
}
