import type { Permission } from '#shared/permissions'

declare module '#app' {
  interface PageMeta {
    /** Pages anyone can open without signing in. */
    public?: boolean
    /** Permission needed to open the page. */
    can?: Permission
  }
}

export {}
