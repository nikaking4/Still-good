const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const globals = require('globals');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    files: ['**/*.test.js'],
    languageOptions: { globals: globals.jest },
  },
  {
    files: ['server/**', 'scripts/**'],
    languageOptions: { globals: globals.node },
  },
  {
    // The swipe deck keeps its Animated value and PanResponder in refs, the pattern React Native documents for gestures.
    files: ['src/RecipesScreen.js'],
    rules: { 'react-hooks/refs': 'off' },
  },
]);
