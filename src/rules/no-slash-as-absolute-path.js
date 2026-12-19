import { isInsidePlatformCheck, pathFunction, propertyName, resolveConst, staticString } from "../utils/ast.js";
import { useBuiltin } from "../utils/imports.js";

/** @type {import("eslint").Rule.RuleModule} */
export default {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow startsWith('/') as the test for an absolute path",
      recommended: true,
      url: "https://github.com/yehonatanshalit/winproof/blob/main/docs/rules/no-slash-as-absolute-path.md",
    },
    fixable: "code",
    schema: [],
    messages: {
      absolute:
        "On Windows an absolute path starts with a drive, such as C:\\, so it counts as relative here, and path.join() makes 'C:\\project\\C:\\file' of it. Use path.isAbsolute().",
    },
  },
  create(context) {
    const sourceCode = context.sourceCode;

    return {
      ConditionalExpression(node) {
        check(node.test, node.consequent, node.alternate);
      },
      // if (!file.startsWith("/")) file = path.join(cwd, file);
      IfStatement(node) {
        if (node.alternate) return;
        const statement = node.consequent.type === "BlockStatement" ? node.consequent.body[0] : node.consequent;
        const assignment = statement?.type === "ExpressionStatement" ? statement.expression : null;
        if (assignment?.type !== "AssignmentExpression" || node.test.type !== "UnaryExpression") return;
        check(node.test.argument, assignment.left, assignment.right);
      },
    };

    /** `test ? file : path.join(dir, file)`, also the other way round with `!test`. */
    function check(test, whenAbsolute, whenRelative) {
      if (test.type === "UnaryExpression" && test.operator === "!") {
        test = test.argument;
        [whenAbsolute, whenRelative] = [whenRelative, whenAbsolute];
      }
      const value = slashTest(test);
      if (!value) return;
      const name = sourceCode.getText(value);
      if (sourceCode.getText(whenAbsolute) !== name) return;
      const joined = resolveConst(whenRelative, sourceCode);
      if (pathFunction(joined, sourceCode) !== "join") return;
      if (/posix/.test(sourceCode.getText(joined.callee))) return;
      const last = joined.arguments.at(-1);
      if (joined.arguments.length < 2 || sourceCode.getText(last) !== name) return;
      if (isInsidePlatformCheck(test, sourceCode)) return;
      context.report({
        node: test,
        messageId: "absolute",
        fix(fixer) {
          const isAbsolute = useBuiltin(context, fixer, "path", "isAbsolute");
          return isAbsolute && [...isAbsolute.fixes, fixer.replaceText(test, `${isAbsolute.local}(${name})`)];
        },
      });
    }

    /** `file` in file.startsWith("/") and file[0] === "/". */
    function slashTest(node) {
      if (node.type === "CallExpression" && node.arguments.length === 1) {
        const isTest = propertyName(node.callee) === "startsWith" && staticString(node.arguments[0]) === "/";
        return isTest ? node.callee.object : null;
      }
      if (node.type !== "BinaryExpression" || !/^===?$/.test(node.operator) || staticString(node.right) !== "/")
        return null;
      const left = node.left;
      if (left.type === "MemberExpression" && left.computed && left.property.value === 0) return left.object;
      if (left.type === "CallExpression" && propertyName(left.callee) === "charAt" && left.arguments[0]?.value === 0) {
        return left.callee.object;
      }
      return null;
    }
  },
};
