import { isInsidePlatformCheck, isNativePath, propertyName, resolveConst, staticString } from "../utils/ast.js";
import { useBuiltin } from "../utils/imports.js";

/** @type {import("eslint").Rule.RuleModule} */
export default {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow taking a native path apart at '/'",
      recommended: true,
      url: "https://github.com/yehonatanshalit/winproof/blob/main/docs/rules/no-split-path-by-slash.md",
    },
    fixable: "code",
    schema: [],
    messages: {
      split: "On Windows this path uses '\\', so splitting it at '/' gives one piece. Split at path.sep.",
      prefix:
        "On Windows this path uses '\\', so it never contains '{{what}}' followed by '/'. Use path.relative(), or path.sep instead of '/'.",
      search:
        "On Windows this path uses '\\', so {{method}}(\"/\") finds nothing. Use path.basename(), path.dirname() or path.sep.",
      list: "On Windows PATH and NODE_PATH are separated by ';', and ':' follows every drive letter. Split at path.delimiter.",
    },
  },
  create(context) {
    const sourceCode = context.sourceCode;

    return {
      CallExpression(node) {
        const callee = node.callee;
        if (callee.type !== "MemberExpression" || isInsidePlatformCheck(node, sourceCode)) return;
        const method = propertyName(callee);
        const arg = node.arguments[0];
        if (!arg) return;

        if (
          method === "split" &&
          node.arguments.length === 1 &&
          staticString(arg) === ":" &&
          isPathVariable(callee.object)
        ) {
          context.report({ node, messageId: "list", fix: replaceWith(arg, "delimiter") });
          return;
        }
        if (!isNativePath(callee.object, sourceCode)) return;
        if (method === "split" && node.arguments.length === 1 && staticString(arg) === "/") {
          context.report({ node, messageId: "split", fix: replaceWith(arg, "sep") });
        } else if ((method === "lastIndexOf" || method === "indexOf") && staticString(arg) === "/") {
          context.report({ node, messageId: "search", data: { method } });
        } else if (method === "startsWith" || method === "replace") {
          const what = pathThenSlash(arg);
          if (what) context.report({ node, messageId: "prefix", data: { what } });
        }
      },
    };

    /** process.env.PATH, also with `?? ""` after it. */
    function isPathVariable(node) {
      node = resolveConst(node, sourceCode);
      if (node?.type === "LogicalExpression") node = node.left;
      const name = propertyName(node);
      return (name === "PATH" || name === "NODE_PATH") && propertyName(node.object) === "env";
    }

    /** `${dir}/` or dir + "/" where dir is a native path. */
    function pathThenSlash(node) {
      node = resolveConst(node, sourceCode);
      let head = null;
      if (node.type === "TemplateLiteral" && node.expressions.length === 1) {
        if (node.quasis[0].value.cooked === "" && node.quasis[1].value.cooked === "/") head = node.expressions[0];
      } else if (node.type === "BinaryExpression" && node.operator === "+" && staticString(node.right) === "/") {
        head = node.left;
      }
      return head && isNativePath(head, sourceCode) ? sourceCode.getText(head) : null;
    }

    function replaceWith(arg, name) {
      return (fixer) => {
        const builtin = useBuiltin(context, fixer, "path", name);
        return builtin && [...builtin.fixes, fixer.replaceText(arg, builtin.local)];
      };
    }
  },
};
