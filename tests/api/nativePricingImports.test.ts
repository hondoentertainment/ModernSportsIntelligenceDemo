import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * Vite resolves extensionless TS imports in unit tests; native Node ESM in
 * Vercel Functions does not. Validate the actual runtime graph of both
 * pricing routes (type-only imports are erased).
 */
function runtimeGraph(entry: string) {
  const seen = new Set<string>();
  const bad: string[] = [];
  function visit(file: string) {
    if (seen.has(file)) return;
    seen.add(file);
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.ESNext, true);
    for (const statement of source.statements) {
      if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
      if (statement.importClause?.isTypeOnly) continue;
      const bindings = statement.importClause?.namedBindings;
      if (bindings && ts.isNamedImports(bindings) && !statement.importClause?.name &&
          bindings.elements.length > 0 && bindings.elements.every(element => element.isTypeOnly)) continue;
      const specifier = statement.moduleSpecifier.text;
      if (!specifier.startsWith('.')) continue;
      if (!specifier.endsWith('.js')) {
        bad.push(file + ': ' + specifier);
        continue;
      }
      const target = resolve(dirname(file), specifier.replace(/\.js$/, '.ts'));
      if (!existsSync(target)) bad.push(file + ': missing ' + specifier);
      else visit(target);
    }
  }
  visit(resolve(entry));
  return { seen, bad };
}

describe('native ESM pricing functions', () => {
  it('uses explicit emitted JS extensions throughout the Vercel route dependency graph', () => {
    for (const entry of ['api/pricing/cardHedgeReview.ts', 'api/pricing/soldComps.ts']) {
      const { seen, bad } = runtimeGraph(entry);
      expect(seen.size).toBeGreaterThan(3);
      expect(bad).toEqual([]);
    }
  });
});
