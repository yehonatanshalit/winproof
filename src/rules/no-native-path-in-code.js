import {
  childProcessFunction,
  findVariable,
  fsFunction,
  isInsidePlatformCheck,
  isNativePath,
  parameterCalls,
  pathFunction,
  propertyName,
  resolveConst,
  staticString,
} from "../utils/ast.js";

// What comes right before the value: import x from "...", import("..."), require("..."), import "...".
const BEFORE =
  /(?:\b(?:import|export)\b[^;"'`]*\bfrom\s*|\bimport\s*\(\s*|(?:^|[;\n])\s*import\s*|\brequire(?:\.resolve)?\s*\(\s*)["'`]$/;

// A line that only source code has. A message can have quotes around a path as well.
const CODE_LINE =
  /(?:^|[;\n])\s*(?:(?:export\s+)?(?:const|let|var)\s+[\w$]+\s*=|(?:module\.)?exports(?:\.\w+)?\s*=|export\s+default\b|import\s[^;"'`\n]*\bfrom\s*["'`])/;
// #!/bin/bash: a shell keeps the '\\' of a path in quotes.
const OTHER_LANGUAGE = /^\s*#!(?!.*\b(?:node|bun|deno|tsx)\b)/;
const CODE_FILE = /\.[cm]?[jt]sx?$/i;
const WRITES = new Set(["writeFile", "writeFileSync", "outputFile", "outputFileSync"]);
// Template tags that leave the values as they are.
const PLAIN_TAGS = /^(?:String\.raw|dedent|outdent|stripIndents?|endent)$/;

// A parameter with such a name holds a path in the file system. basePath and routePath are mostly part of a URL.
const PATH_NAME = /(?:^|[a-z\d_])(?:path|Path|dir|Dir|directory|Directory|folder|Folder)$/;
const URL_NAME = /ur[il]|href|route|public|base|import|module|web|http|page|asset|^path$/i;
const MADE_SAFE = /replace|slash|posix|stringify|normalizePath|escape/i;

/** @type {import("eslint").Rule.RuleModule} */
export default {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow native paths in the strings of generated code",
      recommended: true,
      url: "https://github.com/yehonatanshalit/winproof/blob/main/docs/rules/no-native-path-in-code.md",
    },
    schema: [],
    messages: {
      code: "On Windows this puts a path such as C:\\new\\app into generated code, where '\\n' is a line break and '\\a' is 'a', so the import fails. Use JSON.stringify(pathToFileURL(file).href), or replace '\\' with '/' in a relative path.",
      string:
        "On Windows this puts a path such as C:\\new\\app between quotes in generated code, where '\\n' is a line break and '\\a' is 'a', so the code gets another path. Use JSON.stringify(path) and leave out the quotes around it.",
    },
  },
  create(context) {
    const sourceCode = context.sourceCode;

    return {
      TemplateLiteral: check,
      "BinaryExpression[operator='+']": check,
    };

    function check(node) {
      // Part of a longer text, which is checked as a whole.
      if (isConcatenation(node.parent)) return;
      const parts = partsOf(node);
      if (!parts.some((part) => part.value)) return;
      const inString = valuesInStrings(parts);
      let target;
      parts.forEach(({ value }, i) => {
        if (!value) return;
        const isNative = isNativePath(value, sourceCode);
        let messageId = null;
        if (isNative && BEFORE.test(parts[i - 1]?.text ?? "")) messageId = "code";
        else if (inString.has(i) && !isOtherTag(node)) {
          target ??= targetOf(node) ?? "unknown";
          const isCode = target === "code" || (target === "unknown" && isSourceCode(textOf(parts)));
          if (isNative ? isCode : target === "code" && isPathParameter(value)) messageId = "string";
        }
        if (messageId && !isInsidePlatformCheck(node, sourceCode)) context.report({ node: value, messageId });
      });
    }

    function isConcatenation(node) {
      return node?.type === "BinaryExpression" && node.operator === "+";
    }

    /** The text and the values of `a ${b}` and "a " + b, in order: `{ text }` or `{ value }`. */
    function partsOf(node) {
      if (isConcatenation(node)) return [...partsOf(node.left), ...partsOf(node.right)];
      if (node.type === "TemplateLiteral") {
        return node.quasis.flatMap((quasi, i) => [
          { text: quasi.value.cooked ?? quasi.value.raw },
          ...(node.expressions[i] ? [{ value: node.expressions[i] }] : []),
        ]);
      }
      const text = staticString(node);
      return [text === null ? { value: node } : { text }];
    }

    function textOf(parts) {
      return parts.map((part) => part.text ?? "_").join("");
    }

    function isSourceCode(text) {
      return CODE_LINE.test(text) && !OTHER_LANGUAGE.test(text);
    }

    function isOtherTag(node) {
      const tagged = node.parent;
      return tagged.type === "TaggedTemplateExpression" && !PLAIN_TAGS.test(sourceCode.getText(tagged.tag));
    }

    /** "code" when the text is run or written to a source file, "other" when it surely is not, or null. */
    function targetOf(node, depth = 4) {
      const parent = node.parent;
      if (depth === 0 || !parent) return null;
      if (["AwaitExpression", "TaggedTemplateExpression", "TSAsExpression"].includes(parent.type)) {
        return targetOf(parent, depth);
      }
      // text.trim()
      if (parent.type === "MemberExpression" && parent.object === node) {
        const isTrim = /^trim(?:Start|End)?$/.test(propertyName(parent) ?? "");
        return isTrim && parent.parent.type === "CallExpression" ? targetOf(parent.parent, depth) : null;
      }
      if (parent.type === "VariableDeclarator" && parent.id.type === "Identifier" && parent.init === node) {
        if (parent.parent.kind !== "const") return null;
        const uses = findVariable(parent.id, sourceCode)?.references ?? [];
        const targets = uses.filter((r) => r.isRead()).map((r) => targetOf(r.identifier, depth - 1));
        return targets.find((target) => target === "code") ?? targets.find(Boolean) ?? null;
      }
      // spawn("node", ["-e", text])
      if (parent.type === "ArrayExpression") {
        const before = staticString(parent.elements[parent.elements.indexOf(node) - 1]);
        const isNode = /^(?:-e|--eval|-p|--print|-pe)$/.test(before ?? "");
        const call = parent.parent;
        return isNode &&
          call.type === "CallExpression" &&
          childProcessFunction(call.callee, sourceCode) &&
          /^(?:process\.execPath|["'`]node["'`])$/.test(sourceCode.getText(call.arguments[0]))
          ? "code"
          : null;
      }
      if (parent.type !== "CallExpression" && parent.type !== "NewExpression") return null;
      if (WRITES.has(fsFunction(parent, sourceCode)) && parent.arguments[1] === node) {
        const name = endOfName(parent.arguments[0]);
        if (!/\.\w+$/.test(name ?? "")) return null;
        return CODE_FILE.test(name) ? "code" : "other";
      }
      const callee = sourceCode.getText(parent.callee);
      if (callee === "eval" || callee === "Function") return "code";
      return /^console\.|Error$|^(?:log|logger|debug)\b/.test(callee) ? "other" : null;
    }

    /** What the name of a file ends with: "next.config.mjs" in path.resolve(dir, "./next.config.mjs"). */
    function endOfName(node) {
      node = resolveConst(node, sourceCode);
      if (!node) return null;
      if (isConcatenation(node)) return endOfName(node.right);
      if (node.type === "TemplateLiteral") return node.quasis.at(-1).value.cooked;
      if (["join", "resolve", "normalize"].includes(pathFunction(node, sourceCode))) {
        return endOfName(node.arguments.at(-1));
      }
      if (node.type === "NewExpression" && node.callee.name === "URL") return endOfName(node.arguments[0]);
      return staticString(node);
    }

    /** A parameter that is a path by its name, and that no caller in this file makes safe first. */
    function isPathParameter(node) {
      if (node.type !== "Identifier" || !PATH_NAME.test(node.name) || URL_NAME.test(node.name)) return false;
      const variable = findVariable(node, sourceCode);
      if (variable?.defs[0]?.type !== "Parameter") return false;
      if (variable.references.some((r) => r.isWrite() && !r.init)) return false;
      const used = parameterCalls(node, sourceCode);
      if (!used || used.calls.length === 0) return true;
      return used.calls.some((call) => {
        const given = call.arguments[used.index] && resolveConst(call.arguments[used.index], sourceCode);
        return given && staticString(given) === null && !MADE_SAFE.test(sourceCode.getText(given));
      });
    }
  },
};

/** The indexes of the values that are inside a string of the generated code, and not in a comment or between strings. */
function valuesInStrings(parts) {
  const found = new Set();
  let open = null;
  parts.forEach(({ text }, i) => {
    if (text === undefined) {
      if (open === "'" || open === '"' || open === "`") found.add(i);
      return;
    }
    for (let at = 0; at < text.length; at++) {
      const two = text.slice(at, at + 2);
      if (open === "//" || open === "raw") {
        if (text[at] === (open === "//" ? "\n" : "`")) open = null;
      } else if (open === "/*") {
        if (two === "*/") open = null;
      } else if (open) {
        if (text[at] === "\\") at++;
        // A quote that is not closed on its line was not a string, such as the one in /'/.
        else if (text[at] === open || (text[at] === "\n" && open !== "`")) open = null;
      } else if (two === "//" || two === "/*") {
        open = two;
      } else if (/["'`]/.test(text[at])) {
        open = text[at] === "`" && /\bString\.raw\s*$/.test(text.slice(0, at)) ? "raw" : text[at];
      }
    }
  });
  return found;
}
