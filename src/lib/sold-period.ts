export type SoldPeriod = 'all' | 'this_month' | 'last_month' | 'this_year'

export const SOLD_PERIODS: { label: string; value: SoldPeriod }[] = [
  { label: 'All time', value: 'all' },
  { label: 'This month', value: 'this_month' },
  { label: 'Last month', value: 'last_month' },
  { label: 'This year', value: 'this_year' },
]

/**
 * Whether a yyyy-MM-dd sale date falls in a period, `today` being the same
 * format. A sale with no date only counts towards all time.
 */
export function soldInPeriod(soldDate: string | null, period: SoldPeriod, today: string) {
  if (period === 'all') return true
  if (!soldDate) return false
  if (period === 'this_year') return soldDate.slice(0, 4) === today.slice(0, 4)
  if (period === 'this_month') return soldDate.slice(0, 7) === today.slice(0, 7)
  const [year, month] = today.split('-').map(Number)
  const lastMonth =
    month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, '0')}`
  return soldDate.slice(0, 7) === lastMonth
}
