import withNuxt from './.nuxt/eslint.config.mjs'

export default withNuxt({
  rules: {
    // Props are destructured with defaults, so optional props without a default are intentional.
    'vue/require-default-prop': 'off',
    // Short templates stay on one line; long ones wrap by hand.
    'vue/max-attributes-per-line': 'off',
    'vue/singleline-html-element-content-newline': 'off',
    // `{ a; b }` guards and handlers stay on one line.
    '@stylistic/max-statements-per-line': 'off',
    // Quotes only where a key needs them; numeric keys keep theirs (their translation paths are typed).
    '@stylistic/quote-props': ['error', 'as-needed', { numbers: true }],
    // Types: one member a line with no delimiter, inline members split by `;`.
    '@stylistic/member-delimiter-style': ['error', {
      multiline: { delimiter: 'none' },
      singleline: { delimiter: 'semi', requireLast: false },
    }],
  },
})
