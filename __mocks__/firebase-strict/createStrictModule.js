// Stand-ins for Firebase packages in the functions tests (mapped in jest.config.js).
//
// The real packages live only in functions/node_modules. If one loads during a test, Jest caches
// its path for the rest of that worker process, and later test files' virtual jest.mock calls of
// the same package stop applying, which made unrelated tests fail at random. Mapping every Firebase
// package to a file here keeps one path for all tests, and a test that forgot to mock a package
// gets this clear error instead.

// Keys module loaders and Jest read without meaning to use the package.
const INTROSPECTION_KEYS = new Set([
  'default',
  'then',
  'toJSON',
  'constructor',
  'asymmetricMatch',
  'nodeType',
  'inspect',
  '$$typeof',
  '@@__IMMUTABLE_ITERABLE__@@',
]);

function createStrictModule(name) {
  return new Proxy(
    {},
    {
      get(_target, prop) {
        // Reporting an ES module keeps TypeScript's import helpers from copying the (empty)
        // exports, so real use reaches the error below instead of an undefined property.
        if (prop === '__esModule') return true;
        if (typeof prop === 'symbol' || INTROSPECTION_KEYS.has(prop)) return undefined;
        throw new Error(
          `${name} is not mocked in this test (used: ${String(prop)}). Add ` +
            `jest.mock('${name}', factory, { virtual: true }) to the test file; the Trakt tests ` +
            `point their factories at __tests__/functions/helpers/traktHarness.ts.`
        );
      },
    }
  );
}

module.exports = { createStrictModule };
