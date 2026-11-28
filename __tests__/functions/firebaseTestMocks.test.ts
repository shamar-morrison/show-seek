/**
 * The functions tests map every Firebase package to a file in __mocks__ (jest.config.js), so a
 * real package never loads. One loading used to make Jest ignore other test files' virtual mocks
 * of it for the rest of the worker, failing unrelated tests at random.
 */
// These packages exist only in functions/node_modules, so the linter can't see them; in tests they
// resolve to the stand-ins. Real imports here also check that compiled import code reaches them.
// eslint-disable-next-line import/no-unresolved
import * as admin from 'firebase-admin';
// eslint-disable-next-line import/no-unresolved
import { defineSecret } from 'firebase-functions/params';

describe('Firebase stand-ins for the functions tests', () => {
  it('gives secrets a value even when a test does not mock firebase-functions/params', () => {
    expect(defineSecret('TRAKT_CLIENT_ID').value()).toBe('test-secret');
  });

  it('names the package when a test uses one it did not mock', () => {
    expect(() => admin.firestore()).toThrow(/firebase-admin is not mocked in this test/);
  });

  it.each([
    ['firebase-admin/firestore', 'Timestamp'],
    ['firebase-admin/functions', 'getFunctions'],
    ['firebase-functions/v2/tasks', 'onTaskDispatched'],
    ['firebase-functions/v2/scheduler', 'onSchedule'],
  ])('guards %s too', (moduleName, exportName) => {
    const loaded = jest.requireActual(moduleName) as Record<string, unknown>;
    expect(() => loaded[exportName]).toThrow(/is not mocked in this test/);
  });

  it("still uses a test's own jest.mock factory", () => {
    jest.isolateModules(() => {
      jest.doMock('firebase-admin', () => ({ firestore: () => 'mocked-firestore' }), {
        virtual: true,
      });
      const mocked = require('firebase-admin') as { firestore: () => string };
      expect(mocked.firestore()).toBe('mocked-firestore');
    });
  });
});
