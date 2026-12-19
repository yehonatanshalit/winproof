import { childProcessFunction, isDynamic, propertyName, resolveConst, staticString } from "../utils/ast.js";

const POWERSHELL = /(?:^|[\\/"'\s])(?:powershell|pwsh)(?:\.exe)?(?=$|["'\s])/i;
// A local helper that hands its text to PowerShell: util.powerShell(`...`), runPowerShell(`...`).
const HELPER = /^(?:run|exec|execute|invoke|call)?_?(?:power_?shell|pwsh)(?:_?(?:command|script|sync|async))?$/i;
const ESCAPES = /quot|escap|sanit|encod|base64|(["`])''\1|'\\'\\''/i;
// Numbers cannot end a string, and a whole command is a script on purpose. Only the name tells which it is.
const HARMLESS =
  /(?:^|\b|_)(?:p?pid|port|count|timeout|m?s(?:ecs?)?|seconds|width|height|size|index|id|x|y|command|cmd|script|code)$|(?:Pid|Port|Count|Ms|Seconds|Index|Command|Cmd|Script|Code)$/;

/** @type {import("eslint").Rule.RuleModule} */
export default {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow putting unknown text into a PowerShell command",
      recommended: true,
      security: true,
      url: "https://github.com/yehonatanshalit/winproof/blob/main/docs/rules/no-powershell-interpolation.md",
    },
    schema: [],
    messages: {
      interpolated:
        "'{{value}}' becomes part of a PowerShell script: a quote in it ends the string, and what follows runs as code. This is also how a name such as O'Brien breaks it. Pass the value in an environment variable ($env:NAME) instead.",
    },
  },
  create(context) {
    const sourceCode = context.sourceCode;

    return {
      CallExpression(node) {
        for (const script of scripts(node)) {
          const value = unknownPart(script);
          if (value) {
            context.report({ node, messageId: "interpolated", data: { value: shorten(sourceCode.getText(value)) } });
            return;
          }
        }
      },
    };

    /** The expressions that PowerShell reads as code in this call. */
    function scripts(node) {
      const fn = childProcessFunction(node.callee, sourceCode);
      const [first, second] = node.arguments;
      if (!first) return [];
      if (fn === "exec" || fn === "execSync") {
        const command = resolveConst(first, sourceCode);
        const start =
          command.type === "TemplateLiteral" ? command.quasis[0].value.cooked : staticString(leftmost(command));
        return start && /^\s*"?[^"\s]*(?:powershell|pwsh)/i.test(start) && POWERSHELL.test(start) ? [command] : [];
      }
      if (fn) {
        const program = staticString(resolveConst(first, sourceCode));
        const args = second && resolveConst(second, sourceCode);
        if (!program || !POWERSHELL.test(program) || args?.type !== "ArrayExpression") return [];
        // Everything after -File <script> is passed as a value, which is safe.
        const flags = args.elements.map((e) => (e ? staticString(e) : null));
        if (flags.some((f) => f && /^-(?:f|file|e|ec|enc|encodedcommand)$/i.test(f))) return [];
        return args.elements.filter((e) => e && e.type !== "SpreadElement");
      }
      const name = node.callee.type === "Identifier" ? node.callee.name : propertyName(node.callee);
      return name && HELPER.test(name) ? [first] : [];
    }

    function leftmost(node) {
      while (node.type === "BinaryExpression") node = node.left;
      return node;
    }

    /** The first unknown value that is put into text. Text that is unknown as a whole may be a script on purpose. */
    function unknownPart(node) {
      node = resolveConst(node, sourceCode);
      if (node.type === "BinaryExpression" && node.operator === "+") {
        return unknownOperand(node.left) ?? unknownOperand(node.right);
      }
      if (node.type !== "TemplateLiteral") return null;
      // Get-Process -Id ${ids.join(",")}
      const isNumber = (i) =>
        /-\w*(?:id|first|last|seconds|milliseconds|depth|port)\s*$/i.test(node.quasis[i].value.cooked);
      return node.expressions.find((e, i) => !isNumber(i) && isUnsafe(e)) ?? null;
    }

    function unknownOperand(node) {
      const inner = resolveConst(node, sourceCode);
      if (inner.type === "BinaryExpression" || inner.type === "TemplateLiteral") return unknownPart(inner);
      return isUnsafe(node) ? node : null;
    }

    function isUnsafe(node) {
      const value = resolveConst(node, sourceCode);
      if (value.type === "ConditionalExpression") return isUnsafe(value.consequent) || isUnsafe(value.alternate);
      if (value.type === "BinaryExpression" || value.type === "TemplateLiteral") return unknownPart(value) !== null;
      const text = `${sourceCode.getText(node)} ${sourceCode.getText(value)}`;
      const name = node.type === "Identifier" ? node.name : propertyName(node);
      if (name && HARMLESS.test(name)) return false;
      return !ESCAPES.test(text) && isDynamic(value, sourceCode);
    }
  },
};

function shorten(text) {
  const line = text.replace(/\s+/g, " ");
  return line.length > 40 ? `${line.slice(0, 37)}...` : line;
}
