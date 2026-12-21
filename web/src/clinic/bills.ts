import type { Settings, Usage } from './model'

/* One way to work out a clinic's bill, used by the clinic's Billing page and
   by the owner's console: the pilot covers the first mothers enrolled, up to
   its limit; after that each plan charges as its terms say. */

export type Terms = Pick<Settings, 'plan' | 'pilot_limit' | 'price_per_pregnancy' | 'monthly_fee' | 'monthly_included' | 'success_fee'>

export function monthlyBills(s: Terms, usage: Usage[]) {
  let pilotLeft = s.pilot_limit
  return [...usage].sort((x, y) => x.month.localeCompare(y.month)).map((u) => {
    let bill = 0
    if (s.plan === 'pilot') {
      const free = Math.min(pilotLeft, u.enrolled)
      pilotLeft -= free
      bill = (u.enrolled - free) * s.price_per_pregnancy
    } else if (s.plan === 'per_pregnancy') {
      bill = u.enrolled * s.price_per_pregnancy + u.delivered_here * s.success_fee
    } else {
      bill = s.monthly_fee + Math.max(0, u.enrolled - s.monthly_included) * s.price_per_pregnancy + u.delivered_here * s.success_fee
    }
    return { ...u, bill }
  })
}

// the first day of this month in Dhaka, as the usage view writes it
export const thisMonth = () => {
  const d = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit' }).format(new Date())
  return d.slice(0, 7) + '-01'
}
