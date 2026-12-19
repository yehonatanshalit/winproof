import {
  childProcessFunction,
  enclosingFunction,
  findVariable,
  isDynamic,
  isInOtherPlatformBranch,
  isProcessMember,
  mentionsPlatform,
  propertyName,
  resolveConst,
  staticString,
} from "../utils/ast.js";

const SPAWNERS = new Set(["spawn", "spawnSync", "execFile", "execFileSync"]);
// quoteForCmd(arg), and args.map((arg) => `"${arg}"`)
const ESCAPES = /quot|escap|sanit|`"\$\{|(["'])"\1\s*\+/i;

/** @type {import("eslint").Rule.RuleModule} */
export default {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow passing unknown arguments through a shell without escaping them",
      recommended: true,
      security: true,
      url: "https://github.com/yehonatanshalit/winproof/blob/main/docs/rules/no-unescaped-shell-args.md",
    },
    schema: [],
    messages: {
      windows:
        "On Windows these arguments go through cmd.exe, and Node joins them without quoting: a space splits an argument, and '&' in it starts another command. This is a command injection on Windows only, if any argument comes from outside. Run the program without a shell: use cross-spawn 7.1.1 or later, or process.execPath with the JavaScript file.",
      shell:
        "With a shell Node joins the arguments without quoting them: a space splits an argument, and '&' or ';' in it starts another command. Run the program without a shell. For npm and other .cmd files use cross-spawn 7.1.1 or later.",
      cmd: "cmd.exe reads this command line again: '&' or '|' in an argument starts another command, and Node does not escape them. Run the program itself, or use cross-spawn 7.1.1 or later for a .cmd file.",
    },
  },
  create(context) {
    const sourceCode = context.sourceCode;

    return {
      CallExpression(node) {
        const fn = childProcessFunction(node.callee, sourceCode) ?? crossSpawn(node.callee);
        if (!fn || !SPAWNERS.has(fn) || node.arguments.length < 2) return;
        const args = node.arguments[1];
        if (!isArgumentList(args)) return;
        const messageId = isCmd(node.arguments[0]) ? runsCommand(args) && "cmd" : shellKind(node.arguments[2]);
        if (!messageId || !isDynamic(args, sourceCode) || isEscaped(node, args)) return;
        if (messageId !== "shell" && isInOtherPlatformBranch(node, sourceCode)) return;
        context.report({ node, messageId });
      },
    };

    function crossSpawn(callee) {
      const name = callee.type === "MemberExpression" ? propertyName(callee) : "spawn";
      const id = callee.type === "MemberExpression" ? callee.object : callee;
      if (id.type !== "Identifier") return null;
      const def = findVariable(id, sourceCode)?.defs[0];
      const source =
        def?.type === "ImportBinding"
          ? def.parent.source?.value
          : def?.node.init?.type === "CallExpression" && staticString(def.node.init.arguments[0]);
      return source === "cross-spawn" ? (name === "sync" ? "spawnSync" : name) : null;
    }

    /** The second argument may also be the options: spawn("npm install", { shell: true }). */
    function isArgumentList(node) {
      const value = resolveConst(node, sourceCode);
      if (value.type === "ArrayExpression") return true;
      if (value.type === "ConditionalExpression") return isArgumentList(value.consequent);
      if (value.type === "CallExpression") return propertyName(value.callee) !== null;
      return value.type === "Identifier" && /arg|param|rest|flag/i.test(value.name);
    }

    function isCmd(node) {
      const command = resolveConst(node, sourceCode);
      const name = staticString(command);
      if (name !== null) return /(?:^|[\\/])cmd(?:\.exe)?$/i.test(name);
      const env = command?.type === "LogicalExpression" ? command.left : command;
      return /^comspec$/i.test(propertyName(env) ?? "") && isProcessMember(env.object, "env");
    }

    /** cmd /c <program> <arguments>. A single unknown value after /c is a whole command line, on purpose. */
    function runsCommand(args) {
      const value = resolveConst(args, sourceCode);
      const list = propertyName(value.callee) === "concat" ? resolveConst(value.callee.object, sourceCode) : value;
      if (list?.type !== "ArrayExpression") return false;
      const start = list.elements.findIndex((e) => e && /^\/[ck]$/i.test(staticString(e) ?? ""));
      if (start === -1) return false;
      return list.elements.length > start + 2 || list !== value || isJoined(list.elements[start + 1]);
    }

    /** ["npx", ...args].join(" ") */
    function isJoined(node) {
      return node?.type === "CallExpression" && propertyName(node.callee) === "join";
    }

    /** "windows" when the shell is only used there, "shell" when always, or null. */
    function shellKind(node) {
      if (!node) return null;
      const options = resolveConst(node, sourceCode);
      if (options.type !== "ObjectExpression") return null;
      const values = options.properties
        .filter((p) => p.type === "Property" && !p.computed && (p.key.name ?? p.key.value) === "shell")
        .map((p) => p.value);
      if (node.type === "Identifier") values.push(...laterValues(node));
      for (const value of values) {
        const shell = resolveConst(value, sourceCode);
        if (shell.type === "Literal") {
          if (shell.value) return isWindowsOnly(value) ? "windows" : "shell";
        } else if (mentionsPlatform(shell, sourceCode) && !/!==?\s*["'`]win32/.test(sourceCode.getText(shell))) {
          return "windows";
        }
      }
      return null;
    }

    /** `options.shell = true` further down. */
    function laterValues(identifier) {
      return (findVariable(identifier, sourceCode)?.references ?? [])
        .map((r) => r.identifier.parent)
        .filter((p) => propertyName(p) === "shell" && p.parent.type === "AssignmentExpression" && p.parent.left === p)
        .map((p) => p.parent.right);
    }

    function isWindowsOnly(node) {
      return sourceCode
        .getAncestors(node)
        .some((a) => a.type === "IfStatement" && mentionsPlatform(a.test, sourceCode));
    }

    /** Someone thought about it: the arguments, or the function around the call, mention quoting or escaping. */
    function isEscaped(node, args) {
      if (ESCAPES.test(sourceCode.getText(resolveConst(args, sourceCode)))) return true;
      if (args.type === "Identifier") {
        const writes = findVariable(args, sourceCode)?.references.filter((r) => r.isWrite()) ?? [];
        for (const { identifier } of writes) {
          const block = sourceCode
            .getAncestors(identifier)
            .findLast((a) => /^(?:BlockStatement|VariableDeclaration)$/.test(a.type));
          if (block && ESCAPES.test(sourceCode.getText(block))) return true;
        }
      }
      if (/windowsVerbatimArguments/.test(sourceCode.getText(node))) return true;
      const around = enclosingFunction(node, sourceCode);
      return around !== sourceCode.ast && /\b\w*(?:quote|escape|sanitiz)\w*\s*\(/i.test(sourceCode.getText(around));
    }
  },
};
