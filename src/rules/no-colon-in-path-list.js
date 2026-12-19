import { isInsidePlatformCheck, propertyName, resolveConst, staticString } from "../utils/ast.js";
import { useBuiltin } from "../utils/imports.js";

/** @type {import("eslint").Rule.RuleModule} */
export default {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow joining PATH with ':'",
      recommended: true,
      url: "https://github.com/yehonatanshalit/winproof/blob/main/docs/rules/no-colon-in-path-list.md",
    },
    fixable: "code",
    schema: [],
    messages: {
      list: "On Windows {{name}} is separated by ';'. With ':' the new folder and the first one in {{name}} become one folder that does not exist, and programs in both are not found. Use path.delimiter.",
    },
  },
  create(context) {
    const sourceCode = context.sourceCode;

    return {
      // `${bin}:${process.env.PATH}`
      TemplateLiteral(node) {
        node.expressions.forEach((value, i) => {
          const name = listVariable(value);
          if (!name) return;
          const before = node.quasis[i];
          const after = node.quasis[i + 1];
          const quasi =
            before.value.raw.endsWith(":") && (i > 0 || before.value.raw.length > 1)
              ? before
              : after.value.raw.startsWith(":") && (i < node.expressions.length - 1 || after.value.raw.length > 1)
                ? after
                : null;
          if (!quasi || isInsidePlatformCheck(node, sourceCode)) return;
          context.report({
            node,
            messageId: "list",
            data: { name },
            fix: (fixer) => {
              const delimiter = useBuiltin(context, fixer, "path", "delimiter");
              if (!delimiter) return null;
              // The range of a quasi starts at the "`" or "}" before its text.
              const start = quasi === before ? value.range[0] - 3 : value.range[1] + 1;
              if (sourceCode.text[start] !== ":") return null;
              return [...delimiter.fixes, fixer.replaceTextRange([start, start + 1], `\${${delimiter.local}}`)];
            },
          });
        });
      },
      // bin + ":" + process.env.PATH
      BinaryExpression(node) {
        if (node.operator !== "+") return;
        const name = listVariable(node.right) ?? listVariable(node.left);
        if (!name) return;
        const colon =
          node.left.type === "BinaryExpression" && staticString(node.left.right) === ":"
            ? node.left.right
            : node.parent.type === "BinaryExpression" && node.parent.left === node && staticString(node.right) === ":"
              ? node.right
              : null;
        if (!colon || isInsidePlatformCheck(node, sourceCode)) return;
        context.report({
          node,
          messageId: "list",
          data: { name },
          fix: (fixer) => {
            const delimiter = useBuiltin(context, fixer, "path", "delimiter");
            return delimiter && [...delimiter.fixes, fixer.replaceText(colon, delimiter.local)];
          },
        });
      },
      // [bin, process.env.PATH].join(":")
      CallExpression(node) {
        const separator = node.arguments[0];
        if (propertyName(node.callee) !== "join" || !separator || staticString(separator) !== ":") return;
        const list = resolveConst(node.callee.object, sourceCode);
        if (list.type !== "ArrayExpression") return;
        const name = list.elements.map((e) => e && listVariable(e)).find(Boolean);
        if (!name || isInsidePlatformCheck(node, sourceCode)) return;
        context.report({
          node,
          messageId: "list",
          data: { name },
          fix: (fixer) => {
            const delimiter = useBuiltin(context, fixer, "path", "delimiter");
            return delimiter && [...delimiter.fixes, fixer.replaceText(separator, delimiter.local)];
          },
        });
      },
    };

    /** "PATH" for process.env.PATH, env.PATH ?? "" and the like. */
    function listVariable(node) {
      node = resolveConst(node, sourceCode);
      if (node?.type === "LogicalExpression") node = node.left;
      const name = propertyName(node);
      return (name === "PATH" || name === "NODE_PATH") && /env$/i.test(sourceCode.getText(node.object)) ? name : null;
    }
  },
};
