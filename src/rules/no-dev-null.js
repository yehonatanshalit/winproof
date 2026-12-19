import { childProcessFunction, isInsidePlatformCheck, staticString } from "../utils/ast.js";
import { useBuiltin } from "../utils/imports.js";

const SHELL_RUNNERS = new Set(["exec", "execSync"]);
const REDIRECT = /[<>]\s*\/dev\/null\b/;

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
      if (parts.some((p) => p !== null && REDIRECT.test(p))) {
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
