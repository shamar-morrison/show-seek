// Lightweight mock for firebase-functions/params, mapped in jest.config.js for the functions tests.
//
// The real package lives only in functions/node_modules. When a test loaded it unmocked, Jest
// cached its real path for the rest of that worker process, and later test files' virtual mocks
// of it stopped applying: their code read empty secrets and failed at random. Mapping the package
// here means every test resolves it to this one file. A test's own jest.mock factory still wins.
const defineSecret = (name) => ({
  name,
  value: () => 'test-secret',
});

module.exports = { defineSecret };
