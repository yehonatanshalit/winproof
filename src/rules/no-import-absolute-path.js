import { isNativePath, resolveConst } from "../utils/ast.js";
import { useBuiltin } from "../utils/imports.js";

/** @type {import("eslint").Rule.RuleModule} */
export default {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow import() of a file path that is not turned into a file URL",
      recommended: true,
      url: "https://github.com/yehonatanshalit/winproof/blob/main/docs/rules/no-import-absolute-path.md",
    },
    fixable: "code",
    schema: [],
    messages: {
      path: "import() takes a URL. On Windows this path starts with a drive letter, so it throws ERR_UNSUPPORTED_ESM_URL_SCHEME. Use import(pathToFileURL(path).href).",
    },
  },
  create(context) {
    const sourceCode = context.sourceCode;

    return {
      ImportExpression(node) {
        const source = node.source;
        const value = resolveConst(source, sourceCode);

        // import(path.join(dir, name)), import(file) with `const file = path.resolve(...)`
        if (isNativePath(value, sourceCode) && !isRelativeResult(value, sourceCode)) {
          context.report({ node: source, messageId: "path", fix: toUrl(source) });
          return;
        }
        // import(`${file}?t=${Date.now()}`), import(`${dir}/${name}`)
        if (value.type === "TemplateLiteral" && value.quasis[0].value.cooked === "" && value.expressions.length > 0) {
          const head = value.expressions[0];
          if (!isNativePath(head, sourceCode) || isRelativeResult(resolveConst(head, sourceCode), sourceCode)) return;
          const isWholePath = /^[?#]/.test(value.quasis[1].value.cooked);
          const target = isWholePath ? head : value.quasis.some((q) => /[?#]/.test(q.value.cooked)) ? null : source;
          context.report({ node: source, messageId: "path", fix: target && toUrl(target) });
          return;
        }
        // import(dir + "/" + name)
        if (value.type === "BinaryExpression" && value.operator === "+") {
          let head = value;
          while (head.type === "BinaryExpression" && head.operator === "+") head = head.left;
          if (isNativePath(head, sourceCode) && !isRelativeResult(resolveConst(head, sourceCode), sourceCode)) {
            context.report({ node: source, messageId: "path", fix: toUrl(source) });
          }
        }
      },
    };

    function toUrl(target) {
      return (fixer) => {
        const builtin = useBuiltin(context, fixer, "url", "pathToFileURL");
        if (!builtin) return null;
        return [...builtin.fixes, fixer.replaceText(target, `${builtin.local}(${sourceCode.getText(target)}).href`)];
      };
    }
  },
};

/** path.relative() never gives an absolute path on the same drive; importing it fails everywhere or nowhere. */
function isRelativeResult(node) {
  const callee = node?.type === "CallExpression" ? node.callee : null;
  const name = callee?.type === "Identifier" ? callee.name : callee?.property?.name;
  return name === "relative";
}
