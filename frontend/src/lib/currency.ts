import type { CurrencyCode } from '../types/proposal.ts'

const LOCALE_BY_CURRENCY: Record<CurrencyCode, string> = {
  USD: 'en-US',
  INR: 'en-IN',
  EUR: 'en-IE',
}

export const CURRENCY_CODES: readonly CurrencyCode[] = ['USD', 'INR', 'EUR']

export function isCurrencyCode(value: string | null): value is CurrencyCode {
  return value === 'USD' || value === 'INR' || value === 'EUR'
}

export function formatCurrency(
  amount: number,
  currency: CurrencyCode,
  maximumFractionDigits = 0,
): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0
  return new Intl.NumberFormat(LOCALE_BY_CURRENCY[currency], {
    style: 'currency',
    currency,
    minimumFractionDigits: maximumFractionDigits === 2 ? 2 : 0,
    maximumFractionDigits,
  }).format(safeAmount)
}

export function getCurrencySymbol(currency: CurrencyCode): string {
  const parts = new Intl.NumberFormat(LOCALE_BY_CURRENCY[currency], {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).formatToParts(0)
  return parts.find((part) => part.type === 'currency')?.value ?? currency
}
