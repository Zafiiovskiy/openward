import { HOME_PATH } from './shared/routes'
import tailwindcss from '@tailwindcss/vite'

const strict = {
  strict: true,
  noUncheckedIndexedAccess: true,
  noImplicitOverride: true,
  noFallthroughCasesInSwitch: true,
  noPropertyAccessFromIndexSignature: true,
}

export default defineNuxtConfig({
  modules: ['@nuxt/eslint'],
  // Internal tool behind a login: no server rendering, the server only serves the app and the API.
  ssr: false,
  devtools: { enabled: false },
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
  css: ['~/assets/css/main.css'],
  runtimeConfig: {
    // NUXT_DATA_DIR: where the SQLite database lives. /data in the container.
    dataDir: './.data',
    // NUXT_RELEASE: the version, set from the image's build (OPENWARD_VERSION). /api/health says it.
    release: 'dev',
    // NUXT_MIGRATE_ONLY=1: upgrade the database and stop (`openward migrate`, the updater's trial run).
    migrateOnly: '',
    // NUXT_DEMO=1 fills an empty database with an invented ward (development).
    // NUXT_DEMO=clinic fills it with the lean public demo for a clinic to try, with the
    // passwords in NUXT_DEMO_PASSWORD (the two people) and NUXT_DEMO_ADMIN_PASSWORD.
    demo: '',
    demoPassword: '',
    demoAdminPassword: '',
    // NUXT_DEMO_HEAD_OF_WARD: the clinic demo's head of the ward by name (a secret, so it isn't in the code).
    demoHeadOfWard: '',
    public: {
      // NUXT_PUBLIC_DEMO_NOTICE=1: every page says it's a demo and not for real patients' data.
      demoNotice: '',
    },
  },
  routeRules: { '/': { redirect: HOME_PATH } },
  compatibilityDate: '2026-12-01',
  nitro: {
    preset: 'node-server',
    typescript: { tsConfig: { compilerOptions: strict } },
  },
  vite: { plugins: [tailwindcss()] },
  typescript: { strict: true, tsConfig: { compilerOptions: strict } },
  // One formatting for every file: `npm run lint:fix` rewrites it.
  eslint: {
    config: {
      stylistic: { indent: 2, quotes: 'single', semi: false, commaDangle: 'always-multiline', braceStyle: '1tbs', arrowParens: true },
    },
  },
})
