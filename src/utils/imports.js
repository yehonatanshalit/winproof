/**
 * Plan the edits that make named exports of Node built-ins available in an ES
 * module, plus optional top-level code placed after the imports.
 *
 * `needs` is a list of `{ module, name }`. Returns `{ locals, fixes }`, where
 * `locals.get(name)` is the expression to use (`pathToFileURL`, or
 * `url.pathToFileURL` when the module is already imported whole) and `fixes`
 * are fixer operations that never overlap each other. Returns null when the
 * file is not clearly an ES module or a name is taken, so the caller reports
 * without a fix.
 */
export function addImports(context, fixer, needs, { append = "" } = {}) {
  const sourceCode = context.sourceCode;
  const program = sourceCode.ast;
  if (!isEsModule(context, program)) return null;

  const imports = program.body.filter((n) => n.type === "ImportDeclaration");
  const locals = new Map();
  const addToDecl = new Map(); // ImportDeclaration → names to append
  const newByModule = new Map(); // module → names for a new import statement

  for (const { module, name } of needs) {
    const sources = new Set([module, `node:${module}`]);
    const fromModule = imports.filter((n) => sources.has(n.source.value) && n.importKind !== "type");
    const existing = findLocal(fromModule, name);
    if (existing) {
      // function f(sep) { ... }: there the name means something else.
      if (isShadowed(sourceCode, program, existing.split(".")[0])) return null;
      locals.set(name, existing);
      continue;
    }
    if (isNameTaken(sourceCode, program, name)) return null;
    locals.set(name, name);
    const target = fromModule.find((d) => d.specifiers.some((s) => s.type === "ImportSpecifier"));
    if (target) addToDecl.set(target, [...(addToDecl.get(target) ?? []), name]);
    else newByModule.set(module, [...(newByModule.get(module) ?? []), name]);
  }

  const fixes = [];
  for (const [decl, names] of addToDecl) {
    const named = decl.specifiers.filter((s) => s.type === "ImportSpecifier");
    fixes.push(fixer.insertTextAfter(named[named.length - 1], names.map((n) => `, ${n}`).join("")));
  }

  const quote = imports.length > 0 && sourceCode.getText(imports[0].source).startsWith("'") ? "'" : '"';
  const statements = [...newByModule].map(
    ([module, names]) => `import { ${names.join(", ")} } from ${quote}node:${module}${quote};`,
  );
  if (statements.length > 0 || append) {
    const lastImport = imports[imports.length - 1];
    if (lastImport) {
      // Zero-width inserts at different offsets, so this never overlaps a specifier insert above.
      const text = [...statements.map((s) => `\n${s}`), append ? `\n\n${append}` : ""].join("");
      fixes.push(fixer.insertTextAfter(lastImport, text));
    } else {
      const first = program.body[0];
      if (!first) return null;
      const text = [...statements, ...(append ? ["", append] : [])].join("\n");
      fixes.push(fixer.insertTextBefore(first, append ? `${text}\n\n` : `${text}\n`));
    }
  }
  return { locals, fixes };
}

/** Single-name convenience wrapper: `{ local, fixes }` or null. */
export function useBuiltin(context, fixer, module, name) {
  const plan = addImports(context, fixer, [{ module, name }]);
  return plan && { local: plan.locals.get(name), fixes: plan.fixes };
}

function findLocal(fromModule, name) {
  for (const decl of fromModule) {
    for (const spec of decl.specifiers) {
      if (spec.type === "ImportSpecifier" && importedName(spec) === name && spec.importKind !== "type") {
        return spec.local.name;
      }
    }
  }
  for (const decl of fromModule) {
    for (const spec of decl.specifiers) {
      if (spec.type === "ImportNamespaceSpecifier" || spec.type === "ImportDefaultSpecifier") {
        return `${spec.local.name}.${name}`;
      }
    }
  }
  return null;
}

/**
 * Only add `import` to a file that is clearly an ES module: a CommonJS file
 * parsed in module mode would break if we did.
 */
function isEsModule(context, program) {
  if (program.sourceType !== "module") return false;
  if (/\.m[jt]s$/.test(context.filename)) return true;
  const moduleSyntax = new Set([
    "ImportDeclaration",
    "ExportNamedDeclaration",
    "ExportDefaultDeclaration",
    "ExportAllDeclaration",
  ]);
  if (program.body.some((n) => moduleSyntax.has(n.type))) return true;
  return context.sourceCode.text.includes("import.meta");
}

function importedName(spec) {
  return spec.imported.type === "Identifier" ? spec.imported.name : spec.imported.value;
}

/** True if a function or block inside the module declares `name` again. */
function isShadowed(sourceCode, program, name) {
  const scopes = [...sourceCode.getScope(program).childScopes];
  while (scopes.length > 0) {
    const scope = scopes.pop();
    if (scope.type !== "module" && scope.set.has(name)) return true;
    scopes.push(...scope.childScopes);
  }
  return false;
}

/** True if `name` is declared or referenced anywhere in the module, so adding it could collide. */
export function isNameTaken(sourceCode, program, name) {
  const moduleScope =
    sourceCode.getScope(program).childScopes.find((s) => s.type === "module") ?? sourceCode.getScope(program);
  const seen = new Set();
  const stack = [moduleScope];
  while (stack.length > 0) {
    const scope = stack.pop();
    if (seen.has(scope)) continue;
    seen.add(scope);
    if (scope.set.has(name)) return true;
    if (scope.through.some((ref) => ref.identifier.name === name)) return true;
    stack.push(...scope.childScopes);
  }
  return false;
}
