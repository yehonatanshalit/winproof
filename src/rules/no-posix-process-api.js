import { isInsidePlatformCheck, propertyName } from "../utils/ast.js";

const FUNCTIONS = new Set(
  "getuid geteuid getgid getegid getgroups setuid seteuid setgid setegid setgroups initgroups".split(" "),
);

/** @type {import("eslint").Rule.RuleModule} */
export default {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow process.getuid() and other functions that do not exist on Windows",
      recommended: true,
      url: "https://github.com/yehonatanshalit/winproof/blob/main/docs/rules/no-posix-process-api.md",
    },
    fixable: "code",
    schema: [],
    messages: {
      missing:
        "process.{{name}} does not exist on Windows, so this throws a TypeError there. Use process.{{name}}?.().",
    },
  },
  create(context) {
    const sourceCode = context.sourceCode;

    return {
      CallExpression(node) {
        const callee = node.callee;
        const name = propertyName(callee);
        if (node.optional || !FUNCTIONS.has(name) || sourceCode.getText(callee.object) !== "process") return;
        if (isInsidePlatformCheck(node, sourceCode) || isGuarded(node, `process.${name}`)) return;
        const fix = (fixer) => fixer.insertTextAfter(callee, "?.");
        context.report({ node, messageId: "missing", data: { name }, fix: name.startsWith("get") ? fix : null });
      },
    };

    /** The function is looked for first, in a condition or an early return, or the call is in a try block. */
    function isGuarded(node, name) {
      let child = node;
      for (const ancestor of sourceCode.getAncestors(node).reverse()) {
        const test = ancestor.type === "LogicalExpression" ? ancestor.left : ancestor.test;
        if (test && test !== child && sourceCode.getText(test).includes("process.get")) return true;
        if (ancestor.type === "TryStatement" && ancestor.block === child && ancestor.handler) return true;
        if (ancestor.type === "BlockStatement" || ancestor.type === "Program") {
          const before = ancestor.body.slice(0, ancestor.body.indexOf(child));
          if (before.some((s) => s.type === "IfStatement" && sourceCode.getText(s.test).includes(name))) return true;
        }
        child = ancestor;
      }
      return false;
    }
  },
};
