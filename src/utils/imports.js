/**
 * Make a named export of a Node built-in available in an ES module.
 *
 * Returns `{ local, fixes }`: the expression to use (`pathToFileURL`, or
 * `url.pathToFileURL` when the file already imports the module whole) and the
 * fixer operations that add the import, if one is missing. Returns null when the
 * file is not an ES module or the name is taken, so the caller reports without a fix.
 */
export function useBuiltin(context, fixer, moduleName, name) {
  const sourceCode = context.sourceCode;
  const program = sourceCode.ast;
  if (!isEsModule(context, program)) return null;

  const sources = new Set([moduleName, `node:${moduleName}`]);
  const imports = program.body.filter((n) => n.type === "ImportDeclaration");
  const fromModule = imports.filter((n) => sources.has(n.source.value) && n.importKind !== "type");

  for (const decl of fromModule) {
    for (const spec of decl.specifiers) {
      if (spec.type === "ImportSpecifier" && importedName(spec) === name && spec.importKind !== "type") {
        return { local: spec.local.name, fixes: [] };
      }
    }
  }
  for (const decl of fromModule) {
    for (const spec of decl.specifiers) {
      if (spec.type === "ImportNamespaceSpecifier" || spec.type === "ImportDefaultSpecifier") {
        return { local: `${spec.local.name}.${name}`, fixes: [] };
      }
    }
  }

  if (isNameTaken(sourceCode, program, name)) return null;

  for (const decl of fromModule) {
    const named = decl.specifiers.filter((s) => s.type === "ImportSpecifier");
    if (named.length > 0) {
      return { local: name, fixes: [fixer.insertTextAfter(named[named.length - 1], `, ${name}`)] };
    }
  }

  const quote = imports.length > 0 && sourceCode.getText(imports[0].source).startsWith("'") ? "'" : '"';
  const statement = `import { ${name} } from ${quote}node:${moduleName}${quote};`;
  if (imports.length > 0) {
    return { local: name, fixes: [fixer.insertTextAfter(imports[imports.length - 1], `\n${statement}`)] };
  }
  const first = program.body[0];
  if (!first) return null;
  return { local: name, fixes: [fixer.insertTextBefore(first, `${statement}\n`)] };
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

/** True if `name` is declared or referenced anywhere in the module, so adding an import could collide. */
function isNameTaken(sourceCode, program, name) {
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
