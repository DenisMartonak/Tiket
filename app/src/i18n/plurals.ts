/**
 * Plural rules for our five languages. Hermes, the engine the app runs on, may lack
 * Intl.PluralRules, which i18next needs to pick the right form.
 */
export class SimplePluralRules {
  private readonly slavic: boolean

  constructor(locale?: string | string[]) {
    const lang = String(Array.isArray(locale) ? locale[0] : locale).slice(0, 2)
    this.slavic = lang === 'sk' || lang === 'cs'
  }

  select(n: number): Intl.LDMLPluralRule {
    if (n === 1) return 'one'
    if (!this.slavic) return 'other'
    if (!Number.isInteger(n)) return 'many'
    return n >= 2 && n <= 4 ? 'few' : 'other'
  }

  resolvedOptions() {
    return { pluralCategories: this.slavic ? ['one', 'few', 'many', 'other'] : ['one', 'other'] }
  }
}

export function installPluralRules() {
  if (typeof Intl.PluralRules === 'undefined') {
    Object.defineProperty(Intl, 'PluralRules', { value: SimplePluralRules, configurable: true, writable: true })
  }
}
