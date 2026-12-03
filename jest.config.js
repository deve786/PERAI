/** CareVault's test suite (PERAI's own tests run through tsx: npm test). */
/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-expo',
  testMatch: ['<rootDir>/src/carevault/**/__tests__/**/*.test.ts?(x)', '<rootDir>/src/carevault/**/*.test.ts?(x)'],
  moduleNameMapper: {
    '^@cv/(.*)$': '<rootDir>/src/carevault/$1',
    '^@shared/(.*)$': '<rootDir>/src/carevault/shared/$1',
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@noble/.*|nativewind|react-native-css-interop))',
  ],
};
