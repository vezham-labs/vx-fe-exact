import type { Locale } from '@vx/playground'

export const translate =
  (locale: Locale) => (english: string, tamil: string) =>
    locale === 'ta' ? tamil : english
