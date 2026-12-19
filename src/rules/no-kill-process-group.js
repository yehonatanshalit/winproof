import { isInsidePlatformCheck, isProcessMember } from "../utils/ast.js";

/** @type {import("eslint").Rule.RuleModule} */
export default {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow process.kill(-pid), which only works on POSIX systems",
      recommended: true,
      url: "https://github.com/yehonatanshalit/winproof/blob/main/docs/rules/no-kill-process-group.md",
    },
    schema: [],
    messages: {
      group:
        "Windows has no process groups: process.kill() with a negative pid throws ESRCH and the processes keep running. Use 'taskkill /pid <pid> /T /F' there, or the tree-kill package.",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        if (!isProcessMember(node.callee, "kill")) return;
        const pid = node.arguments[0];
        if (pid?.type !== "UnaryExpression" || pid.operator !== "-" || pid.argument.type === "Literal") return;
        if (isInsidePlatformCheck(node, context.sourceCode) || hasFallback(node, context.sourceCode)) return;
        context.report({ node, messageId: "group" });
      },
    };
  },
};

/** try { process.kill(-pid) } catch { child.kill() } already ends the child on Windows. */
function hasFallback(node, sourceCode) {
  let child = node;
  for (const ancestor of sourceCode.getAncestors(node).reverse()) {
    if (ancestor.type === "TryStatement" && ancestor.block === child) {
      return Boolean(ancestor.handler) && /kill/.test(sourceCode.getText(ancestor.handler));
    }
    if (/Function/.test(ancestor.type)) return false;
    child = ancestor;
  }
  return false;
}
