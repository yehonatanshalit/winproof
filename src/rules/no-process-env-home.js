import { isInsidePlatformCheck, isProcessMember, propertyName } from "../utils/ast.js";
import { useBuiltin } from "../utils/imports.js";

/** @type {import("eslint").Rule.RuleModule} */
export default {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow reading the home directory from process.env.HOME",
      recommended: true,
      url: "https://github.com/yehonatanshalit/winproof/blob/main/docs/rules/no-process-env-home.md",
    },
    fixable: "code",
    schema: [],
    messages: {
      home: "Windows does not set HOME by default (it uses USERPROFILE), so this is usually undefined there. Use homedir() from node:os, which reads HOME on POSIX and USERPROFILE on Windows.",
    },
  },
  create(context) {
    return {
      MemberExpression(node) {
        if (propertyName(node) !== "HOME" || !isProcessMember(node.object, "env")) return;
        const parent = node.parent;
        // Writing HOME (tests often do) is not reading it.
        if (parent.type === "AssignmentExpression" && parent.left === node) return;
        if (parent.type === "UnaryExpression" && parent.operator === "delete") return;
        // HOME ?? fallback / HOME?.trim() || fallback already has a plan for Windows.
        const value = outermostCall(node);
        if (
          value.parent.type === "LogicalExpression" &&
          value.parent.left === value &&
          value.parent.operator !== "&&"
        ) {
          return;
        }
        // { HOME: process.env.HOME } hands the variable on to another program, set or not.
        if (parent.type === "Property" && parent.value === node && parent.key.name === "HOME") return;
        // `process.env.HOME === x` and `"HOME" in env` style checks are not lookups of the home dir.
        if (parent.type === "BinaryExpression") return;
        if (isInsidePlatformCheck(node, context.sourceCode) || hasWindowsFallback(node, context.sourceCode)) return;
        context.report({
          node,
          messageId: "home",
          fix(fixer) {
            const builtin = useBuiltin(context, fixer, "os", "homedir");
            if (!builtin) return null;
            return [...builtin.fixes, fixer.replaceText(node, `${builtin.local}()`)];
          },
        });
      },
    };
  },
};

/** `process.env.HOME?.trim()` for the `process.env.HOME` in it. */
function outermostCall(node) {
  let { parent } = node;
  while (
    (parent.type === "MemberExpression" && parent.object === node) ||
    (parent.type === "CallExpression" && parent.callee === node) ||
    parent.type === "ChainExpression"
  ) {
    node = parent;
    parent = node.parent;
  }
  return node;
}

/** The same statement or function also reads USERPROFILE or calls homedir(), so it has a plan for Windows. */
function hasWindowsFallback(node, sourceCode) {
  const around = sourceCode
    .getAncestors(node)
    .reverse()
    .find((n) => /Function/.test(n.type) || n.parent?.type === "Program" || n.type === "Program");
  return /\bUSERPROFILE\b|\bhomedir\b/i.test(sourceCode.getText(around));
}
