import withNuxt from './.nuxt/eslint.config.mjs'

export default withNuxt({
  rules: {
    // Props are destructured with defaults, so optional props without a default are intentional.
    'vue/require-default-prop': 'off',
  },
})
