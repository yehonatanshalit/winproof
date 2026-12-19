import { fsFunction, isInsidePlatformCheck, resolveConst, staticString } from "../utils/ast.js";

/** @type {import("eslint").Rule.RuleModule} */
export default {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow symbolic links that need administrator rights on Windows",
      recommended: true,
      url: "https://github.com/yehonatanshalit/winproof/blob/main/docs/rules/no-symlink-without-fallback.md",
    },
    schema: [],
    messages: {
      symlink:
        "On Windows {{fn}}() fails with EPERM for ordinary users, unless Developer Mode is on. For a folder pass 'junction' as the type, with an absolute target: it needs no rights and is ignored on other systems. For a file copy it when linking fails.",
    },
  },
  create(context) {
    const sourceCode = context.sourceCode;

    return {
      CallExpression(node) {
        const fn = fsFunction(node, sourceCode);
        if (fn !== "symlink" && fn !== "symlinkSync") return;
        const type = node.arguments[2];
        if (type && !/Function/.test(type.type)) {
          const value = staticString(resolveConst(type, sourceCode));
          // A type that depends on something was thought about.
          if (value !== "dir" && value !== "file") return;
        }
        if (isHandled(node) || isInsidePlatformCheck(node, sourceCode)) return;
        context.report({ node, messageId: "symlink", data: { fn } });
      },
    };

    /** Inside try, or with .catch() or a callback. */
    function isHandled(node) {
      let child = node;
      for (const ancestor of sourceCode.getAncestors(node).reverse()) {
        if (ancestor.type === "TryStatement" && ancestor.block === child && ancestor.handler) return true;
        if (ancestor.type === "MemberExpression" && /^(?:catch|then)$/.test(ancestor.property.name)) return true;
        child = ancestor;
      }
      return node.arguments.some((a) => /Function/.test(a.type));
    }
  },
};
