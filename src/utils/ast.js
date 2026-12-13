/** Small AST predicates shared by the rules. */

/** @param {any} node */
export function isImportMetaUrl(node) {
  return (
    node?.type === "MemberExpression" &&
    !node.computed &&
    node.object.type === "MetaProperty" &&
    node.object.meta.name === "import" &&
    node.object.property.name === "meta" &&
    node.property.type === "Identifier" &&
    node.property.name === "url"
  );
}

/** `process.<name>` with a plain or string-literal key. */
export function isProcessMember(node, name) {
  return (
    node?.type === "MemberExpression" &&
    node.object.type === "Identifier" &&
    node.object.name === "process" &&
    propertyName(node) === name
  );
}

/** `process.argv[1]` */
export function isArgv1(node) {
  return (
    node?.type === "MemberExpression" &&
    node.computed &&
    node.property.type === "Literal" &&
    node.property.value === 1 &&
    isProcessMember(node.object, "argv")
  );
}

/** The static name of a member's property, or null. */
export function propertyName(node) {
  if (node?.type !== "MemberExpression") return null;
  if (!node.computed && node.property.type === "Identifier") return node.property.name;
  if (node.computed && node.property.type === "Literal" && typeof node.property.value === "string") {
    return node.property.value;
  }
  return null;
}

/** The value of a string literal or of a template literal without expressions, or null. */
export function staticString(node) {
  if (node?.type === "Literal" && typeof node.value === "string") return node.value;
  if (node?.type === "TemplateLiteral" && node.expressions.length === 0) {
    return node.quasis[0].value.cooked;
  }
  return null;
}

/** True if `predicate` holds for `node` or any node below it. */
export function containsNode(node, predicate, visitorKeys) {
  if (!node || typeof node.type !== "string") return false;
  if (predicate(node)) return true;
  for (const key of visitorKeys[node.type] ?? []) {
    const child = node[key];
    if (Array.isArray(child)) {
      if (child.some((c) => containsNode(c, predicate, visitorKeys))) return true;
    } else if (containsNode(child, predicate, visitorKeys)) {
      return true;
    }
  }
  return false;
}

const CHILD_PROCESS = new Set(["child_process", "node:child_process"]);

/**
 * The child_process export a callee refers to (`spawn`, `execFile`...), or null.
 * Handles `import { spawn } from "node:child_process"`, `import cp from ...`,
 * `import * as cp from ...` and the same shapes through `require`.
 */
export function childProcessFunction(callee, sourceCode) {
  if (callee.type === "Identifier") {
    const binding = resolveBinding(callee, sourceCode);
    if (binding?.module && CHILD_PROCESS.has(binding.module) && binding.imported) return binding.imported;
    return null;
  }
  if (callee.type === "MemberExpression" && callee.object.type === "Identifier") {
    const name = propertyName(callee);
    if (!name) return null;
    const binding = resolveBinding(callee.object, sourceCode);
    if (binding?.module && CHILD_PROCESS.has(binding.module) && binding.whole) return name;
  }
  return null;
}

/** Where an identifier comes from: `{ module, imported }` for a named import, `{ module, whole: true }` for a namespace/default. */
function resolveBinding(identifier, sourceCode) {
  let scope = sourceCode.getScope(identifier);
  let variable = null;
  while (scope && !variable) {
    variable = scope.set.get(identifier.name) ?? null;
    scope = scope.upper;
  }
  const def = variable?.defs[0];
  if (!def) return null;
  if (def.type === "ImportBinding") {
    const decl = def.parent;
    // TypeScript `import x = require("m")` has no `source`.
    if (decl?.type !== "ImportDeclaration") return null;
    const module = decl.source.value;
    if (def.node.type === "ImportSpecifier") {
      const imported = def.node.imported.type === "Identifier" ? def.node.imported.name : def.node.imported.value;
      return { module, imported };
    }
    return { module, whole: true };
  }
  if (def.type === "Variable" && def.node.init) {
    const init = unwrapRequire(def.node.init);
    if (!init) return null;
    const { module, member } = init;
    if (def.node.id.type === "Identifier") {
      return member ? { module, imported: member } : { module, whole: true };
    }
    if (def.node.id.type === "ObjectPattern" && !member) {
      for (const prop of def.node.id.properties) {
        if (prop.type === "Property" && prop.value.type === "Identifier" && prop.value.name === identifier.name) {
          const key = prop.key.type === "Identifier" ? prop.key.name : prop.key.value;
          return { module, imported: key };
        }
      }
    }
  }
  return null;
}

/** `require("m")` or `require("m").x` → `{ module, member }`. */
function unwrapRequire(node) {
  let member = null;
  if (node.type === "MemberExpression") {
    member = propertyName(node);
    node = node.object;
  }
  if (
    node.type === "CallExpression" &&
    node.callee.type === "Identifier" &&
    node.callee.name === "require" &&
    node.arguments.length === 1
  ) {
    const module = staticString(node.arguments[0]);
    if (module) return { module, member };
  }
  return null;
}

const PLATFORM_TEST = /process\.platform|platform\(\)|win32|is_?win(dows)?\b/i;

/** True if the node sits under an `if`/ternary/`&&` that tests the platform, so Windows is likely handled. */
export function isInsidePlatformCheck(node, sourceCode) {
  for (const ancestor of sourceCode.getAncestors(node)) {
    const test =
      ancestor.type === "IfStatement" || ancestor.type === "ConditionalExpression"
        ? ancestor.test
        : ancestor.type === "LogicalExpression"
          ? ancestor.left
          : null;
    if (test && test !== node && PLATFORM_TEST.test(sourceCode.getText(test))) return true;
  }
  return false;
}
