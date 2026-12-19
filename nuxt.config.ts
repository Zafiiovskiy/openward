import tailwindcss from '@tailwindcss/vite'

const strict = {
  strict: true,
  noUncheckedIndexedAccess: true,
  noImplicitOverride: true,
  noFallthroughCasesInSwitch: true,
  noPropertyAccessFromIndexSignature: true,
}

export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',
  // Internal tool behind a login: no server rendering, the server only serves the app and the API.
  ssr: false,
  devtools: { enabled: false },
  modules: ['@nuxt/eslint'],
  css: ['~/assets/css/main.css'],
  vite: { plugins: [tailwindcss()] },
  typescript: { strict: true, tsConfig: { compilerOptions: strict } },
  nitro: {
    preset: 'node-server',
    typescript: { tsConfig: { compilerOptions: strict } },
  },
  routeRules: { '/': { redirect: '/beds' } },
  runtimeConfig: {
    // NUXT_DATA_DIR: where the SQLite database lives. /data in the container.
    dataDir: './.data',
    // NUXT_DEMO=1 fills an empty database with an invented ward.
    demo: '',
  },
  app: {
    // A new page fades up inside the page card; signing in and out swaps the whole frame the
    // same way. The styles (.page-*, .layout-*) are in main.css.
    pageTransition: { name: 'page' },
    layoutTransition: { name: 'layout', mode: 'out-in' },
    head: {
      title: 'OpenWard',
      htmlAttrs: { lang: 'uk' },
      meta: [{ name: 'viewport', content: 'width=device-width, initial-scale=1' }],
      link: [{ rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
    },
  },
})
