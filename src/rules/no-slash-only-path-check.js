import {
  containsNode,
  enclosingFunction,
  findVariable,
  fsFunction,
  isInsidePlatformCheck,
  isNativePath,
  pathFunction,
  propertyName,
  resolveConst,
  staticString,
} from "../utils/ast.js";
import { useBuiltin } from "../utils/imports.js";

const SEARCH = new Set(["includes", "indexOf", "startsWith", "search"]);
// Signs that the code knows about the other separator, or allows only certain characters.
const KNOWS_WINDOWS =
  /\\\\|\bsep\b|\bwin32\b|\bposix\b|\bbasename\b|\brelative\s*\(|toPosix|slash\s*\(|normalizePath|\^\[(?!\^)/;

/** @type {import("eslint").Rule.RuleModule} */
export default {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow path traversal checks that only know '/'",
      recommended: true,
      security: true,
      url: "https://github.com/yehonatanshalit/winproof/blob/main/docs/rules/no-slash-only-path-check.md",
    },
    fixable: "code",
    schema: [],
    messages: {
      native:
        "On Windows this path has '\\' in it, so it never {{verb}} '{{text}}', and a path outside the folder passes this check. Compare with `..${path.sep}`.",
      input:
        "This check only knows '/'. On Windows '\\' separates folders too, so '..\\..\\secret' passes it, and '{{name}}' is then used as a path. Reject '\\' as well, or check with path.relative() after path.resolve().",
    },
  },
  create(context) {
    const sourceCode = context.sourceCode;

    return {
      CallExpression(node) {
        const callee = node.callee;
        if (callee.type !== "MemberExpression" || node.arguments.length === 0) return;
        const method = propertyName(callee);
        if (method === "test") {
          const pattern = resolveConst(callee.object, sourceCode);
          if (pattern.regex && isSlashPattern(pattern.regex.pattern)) checkInput(node, node.arguments[0]);
          return;
        }
        if (!SEARCH.has(method)) return;
        const text = staticString(node.arguments[0]);
        if (text === null) return;
        if (text === "../" && method !== "search" && isNativeResult(callee.object)) {
          if (isInsidePlatformCheck(node, sourceCode) || hasOtherTest(node, callee.object)) return;
          const verb = method === "startsWith" ? "starts with" : "contains";
          context.report({ node, messageId: "native", data: { verb, text }, fix: withSeparator(node.arguments[0]) });
        } else if (text === "../" || (method !== "startsWith" && (text === "/" || text === "/.."))) {
          checkInput(node, callee.object);
        }
      },
    };

    /** A regular expression that looks for '/' or '../' and not for '\'. */
    function isSlashPattern(pattern) {
      return /^\^?(?:\(\?:\^\|\\?\/\))?(?:\\\.\\\.)?\\?\/(?:\(\?:\\?\/\|\$\))?$/.test(pattern) && pattern !== "^\\/";
    }

    function isNativeResult(node) {
      const value = resolveConst(node, sourceCode);
      const fn = pathFunction(value, sourceCode);
      return fn === "relative" || fn === "normalize" || (fn === "join" && isNativePath(value, sourceCode));
    }

    /** `rel === ".." || rel.startsWith("../") || rel.startsWith("..\\")`, and any other mention of the separator. */
    function hasOtherTest(node, value) {
      let top = node;
      while (top.parent && /^(?:LogicalExpression|UnaryExpression|ParenthesizedExpression)$/.test(top.parent.type)) {
        top = top.parent;
      }
      if (/\\\\|\bsep\b|startsWith\(\s*["'`]\.\.["'`]/.test(sourceCode.getText(top))) return true;
      return /\\\\|\bsep\b|toPosix|slash\(/.test(sourceCode.getText(resolveConst(value, sourceCode)));
    }

    function withSeparator(argument) {
      return (fixer) => {
        const sep = useBuiltin(context, fixer, "path", "sep");
        return sep && [...sep.fixes, fixer.replaceText(argument, `\`..\${${sep.local}}\``)];
      };
    }

    /** `value` is refused when it has a '/', and then goes into a path. */
    function checkInput(node, value) {
      if (value?.type !== "Identifier" || !isRefused(node)) return;
      const variable = findVariable(value, sourceCode);
      if (!variable || isInsidePlatformCheck(node, sourceCode)) return;
      const around = enclosingFunction(node, sourceCode);
      if (around === sourceCode.ast || KNOWS_WINDOWS.test(sourceCode.getText(around))) return;
      const seen = new Set([variable]);
      const reaches = flowsToPath(variable, seen, 3) || resultsOf(around).some((v) => flowsToPath(v, seen, 3));
      if (reaches) context.report({ node, messageId: "input", data: { name: sourceCode.getText(value) } });
    }

    /** The test leads to an error, or to "not valid". */
    function isRefused(node) {
      let child = node;
      let found = true;
      for (let parent = node.parent; parent; child = parent, parent = parent.parent) {
        if (parent.type === "UnaryExpression" && parent.operator === "!") found = !found;
        else if (parent.type === "BinaryExpression") {
          // indexOf() === -1 and < 0 mean "not found"; !== -1, >= 0 and > -1 mean "found".
          if (parent.left !== child || !/^(?:-1|0)$/.test(sourceCode.getText(parent.right))) return false;
          if (/^(?:===?|<)$/.test(parent.operator)) found = !found;
        } else if (parent.type === "IfStatement") {
          return parent.test === child && found && refuses(parent.consequent, isValidator(node));
        } else if (parent.type === "ConditionalExpression") {
          return parent.test === child && isValidator(node) && isNothing(found ? parent.consequent : parent.alternate);
        } else if (parent.type === "ReturnStatement") {
          // return !name.includes("/") in isValidName()
          return !found && isValidator(node);
        } else if (parent.type !== "LogicalExpression") return false;
      }
      return false;
    }

    function isValidator(node) {
      return /valid|safe|allow|ok|check|sanit/i.test(nameOf(enclosingFunction(node, sourceCode)));
    }

    function refuses(statement, inValidator) {
      const last = statement.type === "BlockStatement" ? statement.body.at(-1) : statement;
      if (last?.type === "ThrowStatement") return true;
      if (last?.type !== "ReturnStatement") return false;
      if (!last.argument || isNothing(last.argument)) return inValidator;
      return /\b(?:40[0-4]|[Ee]rror|[Ii]nvalid|[Ff]orbidden|reject|deny|denied)\b|Error\(/.test(
        sourceCode.getText(statement),
      );
    }

    function isNothing(node) {
      return (
        (node.type === "Literal" && (node.value === null || node.value === false)) ||
        (node.type === "Identifier" && node.name === "undefined")
      );
    }

    function nameOf(fn) {
      return (fn.id ?? (fn.parent?.type === "VariableDeclarator" ? fn.parent.id : fn.parent?.key))?.name ?? "";
    }

    /** The variables in this file that hold what `fn` returned, or what it found to be valid. */
    function resultsOf(fn) {
      const id = fn.id ?? (fn.parent?.type === "VariableDeclarator" ? fn.parent.id : null);
      if (id?.type !== "Identifier") return [];
      const found = [];
      for (const { identifier } of findVariable(id, sourceCode)?.references ?? []) {
        const call = identifier.parent;
        if (call.type !== "CallExpression" || call.callee !== identifier) continue;
        if (call.parent.type === "VariableDeclarator" && call.parent.id.type === "Identifier") {
          found.push(findVariable(call.parent.id, sourceCode));
        } else {
          for (const a of call.arguments) if (a.type === "Identifier") found.push(findVariable(a, sourceCode));
        }
      }
      return found.filter(Boolean);
    }

    /** Looks for path.join(root, value), fs.readFile(value) and a local function that does one of those. */
    function flowsToPath(variable, seen, depth) {
      return variable.references.some(({ identifier }) => {
        let child = identifier;
        let parent = identifier.parent;
        // `${name}.json`, dir + name, String(name)
        while (
          parent.type === "TemplateLiteral" ||
          (parent.type === "BinaryExpression" && parent.operator === "+") ||
          parent.type === "SpreadElement"
        ) {
          // `/${name}` does not lead out of a folder.
          if (parent.type === "TemplateLiteral" && parent.quasis[0].value.cooked === "/") return false;
          child = parent;
          parent = parent.parent;
        }
        if (parent.type === "VariableDeclarator" && parent.init === child && parent.id.type === "Identifier") {
          const next = findVariable(parent.id, sourceCode);
          if (!next || seen.has(next) || depth === 0) return false;
          seen.add(next);
          return flowsToPath(next, seen, depth - 1);
        }
        if (parent.type !== "CallExpression" || parent.callee === child) return false;
        const fn = pathFunction(parent, sourceCode);
        const at = parent.arguments.indexOf(child);
        if (fn) return at > 0 && (fn === "resolve" || fn === "join") && !isChecked(parent);
        if (fsFunction(parent, sourceCode)) return at === 0;
        if (depth === 0 || parent.callee.type !== "Identifier") return false;
        const def = findVariable(parent.callee, sourceCode)?.defs[0];
        const target = def?.type === "FunctionName" ? def.node : def?.node?.init;
        const parameter = /Function/.test(target?.type ?? "") ? target.params[at] : null;
        if (parameter?.type !== "Identifier" || KNOWS_WINDOWS.test(sourceCode.getText(target))) return false;
        const next = sourceCode.getDeclaredVariables(target).find((v) => v.name === parameter.name);
        if (!next || seen.has(next)) return false;
        seen.add(next);
        return flowsToPath(next, seen, depth - 1);
      });
    }

    /** The folder is checked again after joining. */
    function isChecked(call) {
      const around = enclosingFunction(call, sourceCode);
      return (
        KNOWS_WINDOWS.test(sourceCode.getText(around)) ||
        (around !== sourceCode.ast &&
          containsNode(
            around.body,
            (n) =>
              n.type === "CallExpression" &&
              propertyName(n.callee) === "startsWith" &&
              staticString(n.arguments[0]) === null,
            sourceCode.visitorKeys,
          ))
      );
    }
  },
};
