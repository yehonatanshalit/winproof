import { childProcessFunction, isInsidePlatformCheck, staticString } from "../utils/ast.js";
import { useBuiltin } from "../utils/imports.js";

const SHELL_RUNNERS = new Set(["exec", "execSync"]);
const PATCH = /diff --git|\+\+\+ [$ab\\/]|createTwoFilesPatch/;
const REDIRECT = /[<>]\s*\/dev\/null\b/;

/** The static name of a property key or member property, or null. */
function propertyName(node) {
  const key = node.type === "MemberExpression" ? node.property : node.key;
  if (!node.computed && key.type === "Identifier") return key.name;
  return typeof key.value === "string" ? key.value : null;
}

function isGitVariable(name) {
  return typeof name === "string" && name.startsWith("GIT_");
}

/** True when one of the two values starts with `a/` or `b/`, as the paths in a patch do. */
function isPatchSide({ consequent, alternate }) {
  return [consequent, alternate].some((side) => {
    const start = side.type === "TemplateLiteral" ? side.quasis[0].value.cooked : staticString(side);
    return /^[ab]\//.test(start ?? "");
  });
}

/** @type {import("eslint").Rule.RuleModule} */
export default {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow the POSIX-only /dev/null path",
      recommended: true,
      url: "https://github.com/yehonatanshalit/winproof/blob/main/docs/rules/no-dev-null.md",
    },
    fixable: "code",
    schema: [],
    messages: {
      path: "'/dev/null' does not exist on Windows. Use devNull from node:os, which is '\\\\.\\nul' there.",
      redirect:
        "cmd.exe has no /dev/null, so this command fails on Windows. Pass stdio: 'ignore' (or 'pipe' and drop the output) instead of redirecting in the shell.",
    },
  },
  create(context) {
    const sourceCode = context.sourceCode;

    function checkShellCommand(node) {
      const parts = node.type === "TemplateLiteral" ? node.quasis.map((q) => q.value.cooked) : [staticString(node)];
      if (parts.some((p) => p !== null && REDIRECT.test(p)) && !isInsidePlatformCheck(node, sourceCode)) {
        context.report({ node, messageId: "redirect" });
      }
    }

    return {
      Literal(node) {
        if (node.value !== "/dev/null") return;
        const parent = node.parent;
        // Comparing against it, or using it as a key, is harmless.
        if (parent.type === "BinaryExpression" || parent.type === "SwitchCase") return;
        if (parent.type === "Property" && parent.key === node) return;
        // An argument for another program: git, for one, understands /dev/null on Windows too.
        if (parent.type === "ArrayExpression") return;
        // A GIT_* variable such as GIT_CONFIG_GLOBAL or GIT_GRAFT_FILE: git reads it, and Git for Windows
        // maps /dev/null to its null device.
        if (parent.type === "Property" && parent.value === node && isGitVariable(propertyName(parent))) return;
        if (
          parent.type === "AssignmentExpression" &&
          parent.right === node &&
          parent.left.type === "MemberExpression" &&
          isGitVariable(propertyName(parent.left))
        ) {
          return;
        }
        // added ? "/dev/null" : oldPath, in code that makes or reads patches: there it stands for "no file".
        if (parent.type === "ConditionalExpression" && (isPatchSide(parent) || PATCH.test(sourceCode.text))) return;
        if (parent.type === "ImportDeclaration" || parent.type === "ExportNamedDeclaration") return;
        if (parent.type === "TSLiteralType") return;
        if (isInsidePlatformCheck(node, context.sourceCode)) return;
        context.report({
          node,
          messageId: "path",
          fix(fixer) {
            const builtin = useBuiltin(context, fixer, "os", "devNull");
            if (!builtin) return null;
            return [...builtin.fixes, fixer.replaceText(node, builtin.local)];
          },
        });
      },
      CallExpression(node) {
        const fn = childProcessFunction(node.callee, sourceCode);
        if (!fn || !SHELL_RUNNERS.has(fn) || !node.arguments[0]) return;
        checkShellCommand(node.arguments[0]);
      },
    };
  },
};
