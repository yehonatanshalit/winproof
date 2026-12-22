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
        const at = node.expressions.findIndex((value, i) => listVariable(value) && isJoined(node.quasis, i));
        const isList = node.expressions.length > 1 && node.quasis.slice(1, -1).some((q) => q.value.raw === ":");
        const name = at === -1 ? isList && destination(node) : listVariable(node.expressions[at]);
        if (!name || isInsidePlatformCheck(node, sourceCode)) return;
        context.report({
          node,
          messageId: "list",
          data: { name },
          fix: (fixer) => {
            const colons = node.quasis.map(colonsIn);
            // A list with half of its colons replaced is still broken.
            if (colons.includes(null)) return null;
            const delimiter = useBuiltin(context, fixer, "path", "delimiter");
            if (!delimiter) return null;
            const replace = (start) => fixer.replaceTextRange([start, start + 1], `\${${delimiter.local}}`);
            return [...delimiter.fixes, ...colons.flat().map(replace)];
          },
        });
      },
      // bin + ":" + process.env.PATH
      BinaryExpression(node) {
        if (node.operator !== "+" || isSum(node.parent)) return;
        const parts = flattenSum(node);
        const isColon = (part) => part !== undefined && staticString(part) === ":";
        const at = parts.findIndex((part, i) => listVariable(part) && (isColon(parts[i - 1]) || isColon(parts[i + 1])));
        // "PATH" + ":" + process.env.PATH
        const isLabel = at === 2 && !isColon(parts[3]) && isWord(staticString(parts[0]));
        if (at === -1 || isLabel || isInsidePlatformCheck(node, sourceCode)) return;
        context.report({
          node,
          messageId: "list",
          data: { name: listVariable(parts[at]) },
          fix: (fixer) => {
            const others = parts.filter((part) => !isColon(part));
            if (others.some((part) => (staticString(part) ?? "").includes(":"))) return null;
            const delimiter = useBuiltin(context, fixer, "path", "delimiter");
            const replace = (part) => fixer.replaceText(part, delimiter.local);
            return delimiter && [...delimiter.fixes, ...parts.filter(isColon).map(replace)];
          },
        });
      },
      // [bin, process.env.PATH].join(":")
      CallExpression(node) {
        const separator = node.arguments[0];
        if (propertyName(node.callee) !== "join" || !separator || staticString(separator) !== ":") return;
        const list = resolveConst(node.callee.object, sourceCode);
        if (list.type !== "ArrayExpression") return;
        const name = list.elements.map((e) => e && listVariable(e)).find(Boolean) ?? destination(node);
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

    /** True if a ':' that separates two folders comes right before or after value `i` of a template. */
    function isJoined(quasis, i) {
      const before = /(?:^|:)([^:]*):$/.exec(quasis[i].value.raw);
      const after = /^:([^:]*)(?::|$)/.exec(quasis[i + 1].value.raw);
      const isLast = i + 1 === quasis.length - 1;
      // Next to a value, `${dir}bin:`, the text goes on from it. Alone it has to be a folder: `PATH:` is a label.
      const isFolder = (text, isAlone) => !/\s/.test(text) && (!isAlone || /[\\/~]|^\./.test(text));
      if (before && isFolder(before[1], i === 0 || before[0].length < quasis[i].value.raw.length)) return true;
      return after !== null && isFolder(after[1], isLast || after[1] !== "");
    }

    /** Where the ':' of a part of a template are in the file, or null if one of them may not separate folders. */
    function colonsIn(quasi) {
      const { raw } = quasi.value;
      if (!raw.includes(":")) return [];
      // The range of a quasi starts at the "`" or "}" before its text.
      const start = quasi.range[0] + (/[`}]/.test(sourceCode.text[quasi.range[0]]) ? 1 : 0);
      if (!sourceCode.text.startsWith(raw, start) || /\s|:\/\/|(?:^|[^\w])[a-z]:[\\/]/i.test(raw)) return null;
      return [...raw.matchAll(/:/g)].map((match) => start + match.index);
    }

    /** "PATH" for the value of `process.env.PATH = value` and of `env: { PATH: value }`. */
    function destination(node) {
      const { parent } = node;
      if (parent.type === "AssignmentExpression" && parent.right === node) return listVariable(parent.left);
      if (parent.type !== "Property" || parent.value !== node || parent.computed) return null;
      const name = parent.key.name ?? parent.key.value;
      const owner = parent.parent.parent;
      const ownerName =
        owner.type === "Property" ? owner.key.name : owner.type === "VariableDeclarator" && owner.id.name;
      return (name === "PATH" || name === "NODE_PATH") && /env$/i.test(ownerName || "") ? name : null;
    }

    /** "PATH" for process.env.PATH, env.PATH ?? "" and the like. */
    function listVariable(node) {
      node = resolveConst(node, sourceCode);
      if (node?.type === "LogicalExpression") node = node.left;
      const name = propertyName(node);
      return (name === "PATH" || name === "NODE_PATH") && /env$/i.test(sourceCode.getText(node.object)) ? name : null;
    }
  },
};

function isSum(node) {
  return node.type === "BinaryExpression" && node.operator === "+";
}

/** a + ":" + b → [a, ":", b] */
function flattenSum(node) {
  return isSum(node) ? [...flattenSum(node.left), ...flattenSum(node.right)] : [node];
}

function isWord(text) {
  return text !== null && /^[^\\/~.]+$/.test(text);
}
