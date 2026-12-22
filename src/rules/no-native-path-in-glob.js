import {
  findVariable,
  isInsidePlatformCheck,
  isNativePath,
  isRelativeJoin,
  pathFunction,
  propertyName,
  resolveConst,
  staticString,
} from "../utils/ast.js";

// In the patterns of these packages '\' escapes the next character, on every system.
const PACKAGES = new Set(["glob", "fast-glob", "globby", "tinyglobby"]);
const MAGIC = /[*?{[]/;
// They take a path or change a pattern, and do not search.
const HELPERS = /^(?:convertPathToPattern|escape(?:Path)?|unescape|hasMagic|isDynamicPattern|isGitIgnored(?:Sync)?)$/;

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
        const noEscape = optionValue(options, "windowsPathsNoEscape");
        if (module === "glob" && noEscape && noEscape.value !== false) return;
        const first = resolveConst(node.arguments[0], sourceCode);
        // tinyglobby also takes everything in one object: glob({ patterns, ignore })
        for (const list of [optionValue(first, "patterns") ?? first, optionValue(options ?? first, "ignore")]) {
          for (const pattern of patternsIn(list)) {
            if (isNativePattern(pattern, module))
              context.report({ node: pattern, messageId: "glob", data: { module } });
          }
        }
      },
    };

    function patternsIn(list) {
      const value = list && resolveConst(list, sourceCode);
      const patterns = value?.type === "ArrayExpression" ? value.elements : [value];
      return patterns.filter((pattern) => pattern && pattern.type !== "SpreadElement");
    }

    function optionValue(object, name) {
      const properties = object?.type === "ObjectExpression" ? object.properties : [];
      return properties.find((p) => p.type === "Property" && (p.key.name ?? p.key.value) === name)?.value;
    }

    /** The package that a callee comes from: glob(), glob.sync(), fg.async(), globSync()... */
    function globPackage(callee) {
      if (HELPERS.test(propertyName(callee) ?? importedName(callee) ?? "")) return null;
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

    /** `escape` for `import { escape as e } from "glob"` and for a destructured require. */
    function importedName(callee) {
      if (callee.type !== "Identifier") return null;
      const def = findVariable(callee, sourceCode)?.defs[0];
      return def?.node.type === "ImportSpecifier" ? (def.node.imported.name ?? null) : callee.name;
    }

    /** path.join(dir, "*.js") and `${dir}/*.js` with a native dir. */
    function isNativePattern(node, module) {
      node = resolveConst(node, sourceCode);
      const fn = pathFunction(node, sourceCode);
      if (fn === "join" || fn === "resolve" || fn === "normalize") {
        return !/path\.posix|\bposix\b/.test(sourceCode.getText(node.callee)) && node.arguments.some(hasMagic);
      }
      if (node.type === "TemplateLiteral") {
        return (
          node.quasis.some((q) => MAGIC.test(q.value.cooked ?? "")) &&
          node.expressions.some((e) => isNativeFolder(e, module))
        );
      }
      return (
        node.type === "BinaryExpression" &&
        node.operator === "+" &&
        isNativeFolder(node.left, module) &&
        hasMagic(node.right)
      );
    }

    /** glob itself accepts `C:\\app/*.js`, where only the folder before the first "/" has "\\", but not `src\\a/*.js`. */
    function isNativeFolder(node, module) {
      if (!isNativePath(node, sourceCode)) return false;
      const isRelative =
        isRelativeJoin(node, sourceCode) || pathFunction(resolveConst(node, sourceCode), sourceCode) === "relative";
      return module !== "glob" || isRelative;
    }

    function hasMagic(node) {
      const value = resolveConst(node, sourceCode);
      const text =
        value.type === "TemplateLiteral" ? value.quasis.map((q) => q.value.cooked).join("") : staticString(value);
      return text !== null && MAGIC.test(text);
    }
  },
};
