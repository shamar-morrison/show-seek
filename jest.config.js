const { getPriority, setPriority } = require('os');

// Test workers inherit this, so other apps get the processor first.
if (getPriority() < 10) setPriority(10);

/** @type {import('jest').Config} */
module.exports = {
  // More workers barely finish sooner, but use about twice the processor time.
  maxWorkers: 2,
  projects: [
    // ── App tests (React Native / Expo) ──
    {
      displayName: 'app',
      testEnvironment: 'node',
      setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
      testMatch: ['<rootDir>/__tests__/**/*.test.[jt]s?(x)'],
      testPathIgnorePatterns: ['<rootDir>/__tests__/functions/'],
      moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json', 'node'],
      moduleNameMapper: {
        '^@/assets/.*\\.(png|jpg|jpeg|gif|webp|svg|mp4|ttf|otf|woff|woff2)$':
          '<rootDir>/__mocks__/fileMock.js',
        '^@/(.*)$': '<rootDir>/$1',
        '^react-native$': '<rootDir>/__mocks__/react-native.js',
        '\\.(png|jpg|jpeg|gif|webp|svg|mp4|ttf|otf|woff|woff2)$': '<rootDir>/__mocks__/fileMock.js',
      },
      transform: {
        '^.+\\.(js|jsx|ts|tsx)$': 'babel-jest',
      },
      transformIgnorePatterns: [
        'node_modules/(?!(.pnpm/)?(' +
          '@react-native(-community)?|' +
          '@react-native\\/.*|' +
          'expo(nent)?|' +
          '@expo(nent)?\\/.*|' +
          '@expo-google-fonts\\/.*|' +
          '@expo-google-fonts\\+.*|' +
          '@tanstack\\/.*|' +
          '@nkzw\\+.*|' +
          '@nkzw\\/.*' +
          '))',
      ],
      collectCoverageFrom: [
        'app/**/*.{ts,tsx}',
        'src/api/**/*.{ts,tsx}',
        'src/context/**/*.{ts,tsx}',
        'src/firebase/**/*.{ts,tsx}',
        'src/services/**/*.{ts,tsx}',
        'src/utils/**/*.{ts,tsx}',
        'src/hooks/**/*.{ts,tsx}',
        'src/components/**/*.{ts,tsx}',
        '!**/*.d.ts',
        '!**/node_modules/**',
      ],
      clearMocks: true,
    },

    // ── Cloud Functions tests (plain Node.js / TypeScript) ──
    {
      displayName: 'functions',
      testEnvironment: 'node',
      testMatch: ['<rootDir>/__tests__/functions/**/*.test.ts'],
      moduleFileExtensions: ['ts', 'js', 'json', 'node'],
      moduleNameMapper: {
        '^@/(.*)$': '<rootDir>/$1',
        '^googleapis$': '<rootDir>/__mocks__/googleapis.js',
        '^firebase-functions/v2/https$': '<rootDir>/__mocks__/firebase-functions-v2-https.js',
        // Firebase packages live only in functions/node_modules, and each must resolve to one file
        // in every test: when a test loaded a real package, Jest cached its path for the rest of
        // the worker and other files' virtual jest.mock calls stopped applying (random failures).
        // params gets working secrets; the rest throw a clear error unless the test mocks them.
        // Specific entries first: Jest uses the first pattern that matches.
        '^firebase-functions/params$': '<rootDir>/__mocks__/firebase-functions-params.js',
        '^firebase-functions/v2/tasks$':
          '<rootDir>/__mocks__/firebase-strict/firebase-functions-v2-tasks.js',
        '^firebase-admin$': '<rootDir>/__mocks__/firebase-strict/firebase-admin.js',
        '^firebase-admin/firestore$':
          '<rootDir>/__mocks__/firebase-strict/firebase-admin-firestore.js',
        '^firebase-admin/functions$':
          '<rootDir>/__mocks__/firebase-strict/firebase-admin-functions.js',
        '^firebase-(admin|functions)(/.*)?$': '<rootDir>/__mocks__/firebase-strict/other.js',
      },
      transform: {
        '^.+\\.ts$': [
          'ts-jest',
          {
            tsconfig: '<rootDir>/functions/tsconfig.json',
            diagnostics: false,
            isolatedModules: true,
          },
        ],
      },
      clearMocks: true,
    },
  ],
};
