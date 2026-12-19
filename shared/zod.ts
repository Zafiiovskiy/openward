import { z } from 'zod'

/** Default validation messages in Ukrainian, on the server and in the browser alike. */
export function useUkrainianMessages() {
  z.config(z.locales.uk())
}
