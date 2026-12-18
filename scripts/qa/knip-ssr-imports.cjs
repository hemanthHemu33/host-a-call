const path = require('node:path');
const ts = require('typescript');

function createSsrCompiler(appRoot) {
  const root = path.resolve(appRoot);
  return (source, filename) => {
    const relative = path.relative(path.join(root, 'test'), filename);
    if (
      relative === '..' ||
      relative.startsWith('..' + path.sep) ||
      path.isAbsolute(relative) ||
      !filename.endsWith('.mjs') ||
      !source.includes('ssrLoadModule')
    )
      return source;
    const tree = ts.createSourceFile(
      filename,
      source,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.JS,
    );
    const imports = [],
      edits = [];
    let ordinal = 0;
    const invalid = () =>
      new Error(
        `Unsupported SSR import in Admin test ${relative}; use a literal /src/ path and explicit named destructuring.`,
      );
    const visit = (node) => {
      if (
        ts.isCallExpression(node) &&
        ((ts.isPropertyAccessExpression(node.expression) &&
          node.expression.name.text === 'ssrLoadModule') ||
          (ts.isElementAccessExpression(node.expression) &&
            node.expression.argumentExpression &&
            ts.isStringLiteralLike(node.expression.argumentExpression) &&
            node.expression.argumentExpression.text === 'ssrLoadModule'))
      ) {
        const id = node.arguments[0];
        if (
          !id ||
          !ts.isStringLiteralLike(id) ||
          !id.text.startsWith('/src/') ||
          /[?#%\\\0]/.test(id.text)
        )
          throw invalid();
        const target = path.resolve(root, '.' + id.text);
        const inside = path.relative(path.join(root, 'src'), target);
        if (
          !inside ||
          inside === '..' ||
          inside.startsWith('..' + path.sep) ||
          path.isAbsolute(inside)
        )
          throw invalid();
        let value = node;
        while (
          ts.isAwaitExpression(value.parent) ||
          ts.isParenthesizedExpression(value.parent)
        )
          value = value.parent;
        const owner = value.parent;
        let bindings;
        if (
          ts.isVariableDeclaration(owner) &&
          owner.initializer === value &&
          ts.isObjectBindingPattern(owner.name)
        )
          bindings = owner.name.elements;
        else if (
          ts.isBinaryExpression(owner) &&
          owner.right === value &&
          owner.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
          ts.isObjectLiteralExpression(owner.left)
        )
          bindings = owner.left.properties;
        else if (ts.isExpressionStatement(owner)) bindings = [];
        else throw invalid();
        let specifier = path
          .relative(path.dirname(filename), target)
          .replaceAll(path.sep, '/');
        if (!specifier.startsWith('.')) specifier = './' + specifier;
        const properties = [];
        for (const binding of bindings) {
          if (
            (ts.isBindingElement(binding) && binding.dotDotDotToken) ||
            ts.isSpreadAssignment(binding)
          )
            throw invalid();
          const name = ts.isBindingElement(binding)
            ? (binding.propertyName ?? binding.name)
            : binding.name;
          if (
            !name ||
            (!ts.isIdentifier(name) && !ts.isStringLiteralLike(name))
          )
            throw invalid();
          let alias;
          do {
            alias = `__knip_ssr_${ordinal++}`;
          } while (source.includes(alias));
          const exported = /^[A-Za-z_$][\w$]*$/.test(name.text)
            ? name.text
            : JSON.stringify(name.text);
          imports.push(
            `import { ${exported} as ${alias} } from ${JSON.stringify(specifier)};`,
          );
          properties.push(`${JSON.stringify(name.text)}: ${alias}`);
        }
        if (!bindings.length)
          imports.push(`import {} from ${JSON.stringify(specifier)};`);
        // Keep the original call/receiver/options so their dependency edges remain visible.
        if (properties.length)
          edits.push({
            start: node.getStart(tree),
            end: node.end,
            text: `(${node.getText(tree)}, { ${properties.join(', ')} })`,
          });
      }
      ts.forEachChild(node, visit);
    };
    visit(tree);
    if (!imports.length) return source;
    for (const edit of edits.sort((a, b) => b.start - a.start))
      source = source.slice(0, edit.start) + edit.text + source.slice(edit.end);
    const prelude = imports.join('\n') + '\n';
    const firstLine = source.startsWith('#!') ? source.indexOf('\n') + 1 : 0;
    return source.slice(0, firstLine) + prelude + source.slice(firstLine);
  };
}

module.exports = { createSsrCompiler };
