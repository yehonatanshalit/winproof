import {
  findVariable,
  isInsidePlatformCheck,
  isNativePath,
  pathFunction,
  propertyName,
  resolveConst,
  staticString,
} from "../utils/ast.js";

// In the patterns of these packages '\' escapes the next character, on every system.
const PACKAGES = new Set(["glob", "fast-glob", "globby", "tinyglobby"]);
const MAGIC = /[*?{[]/;

/** @type {import("eslint").Rule.RuleModule} */
export default {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow native paths in glob patterns",
      recommended: true,
      url: "https://github.com/yehonatanshalit/winproof/blob/main/docs/rules/no-native-path-in-glob.md",
    },
    schema: [],
    messages: {
      glob: "On Windows this pattern has '\\' in it, which {{module}} reads as an escape, so it matches nothing and gives no error. Pass the folder as `cwd` and write the pattern with '/', or use path.posix.join() for a relative one.",
    },
  },
  create(context) {
    const sourceCode = context.sourceCode;

    return {
      CallExpression(node) {
        const module = globPackage(node.callee);
        if (!module || node.arguments.length === 0 || isInsidePlatformCheck(node, sourceCode)) return;
        const options = node.arguments[1] && resolveConst(node.arguments[1], sourceCode);
        if (options && /windowsPathsNoEscape/.test(sourceCode.getText(options))) return;
        const first = resolveConst(node.arguments[0], sourceCode);
        const patterns = first.type === "ArrayExpression" ? first.elements : [first];
        for (const pattern of patterns) {
          if (pattern && pattern.type !== "SpreadElement" && isNativePattern(pattern)) {
            context.report({ node: pattern, messageId: "glob", data: { module } });
          }
        }
      },
    };

    /** The package that a callee comes from: glob(), glob.sync(), fg.async(), globSync()... */
    function globPackage(callee) {
      if (callee.type === "MemberExpression") callee = callee.object;
      if (callee.type !== "Identifier") return null;
      const def = findVariable(callee, sourceCode)?.defs[0];
      let source = def?.type === "ImportBinding" ? def.parent.source?.value : null;
      if (def?.type === "Variable" && def.node.init) {
        let init = def.node.init;
        if (init.type === "MemberExpression") init = init.object;
        if (init.type === "CallExpression" && init.callee.name === "require") source = staticString(init.arguments[0]);
        // const globAsync = promisify(glob)
        else if (init.type === "CallExpression" && /promisify/.test(sourceCode.getText(init.callee))) {
          return init.arguments[0] ? globPackage(init.arguments[0]) : null;
        }
      }
      return PACKAGES.has(source) ? source : null;
    }

    /** path.join(dir, "*.js") and `${dir}/*.js` with a native dir. */
    function isNativePattern(node) {
      node = resolveConst(node, sourceCode);
      const fn = pathFunction(node, sourceCode);
      if (fn === "join" || fn === "resolve" || fn === "normalize") {
        return !/path\.posix|\bposix\b/.test(sourceCode.getText(node.callee)) && node.arguments.some(hasMagic);
      }
      if (node.type === "TemplateLiteral") {
        return (
          node.quasis.some((q) => MAGIC.test(q.value.cooked ?? "")) &&
          node.expressions.some((e) => isNativePath(e, sourceCode))
        );
      }
      return (
        node.type === "BinaryExpression" &&
        node.operator === "+" &&
        isNativePath(node.left, sourceCode) &&
        hasMagic(node.right)
      );
    }

    function hasMagic(node) {
      const value = resolveConst(node, sourceCode);
      const text =
        value.type === "TemplateLiteral" ? value.quasis.map((q) => q.value.cooked).join("") : staticString(value);
      return text !== null && MAGIC.test(text);
    }
  },
};
