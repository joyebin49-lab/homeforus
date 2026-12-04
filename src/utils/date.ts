const DAY_MS = 86_400_000
const koreaDate = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
})

export function todayInKorea(now = new Date()): string {
  const parts = koreaDate.formatToParts(now)
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(p => p.type === type)!.value
  return `${part('year')}-${part('month')}-${part('day')}`
}

// Calendar dates are compared as UTC day numbers, never as local instants.
export function dateDay(value: string | null | undefined): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value?.trim() ?? '')
  if (!match) return null
  const [, year, month, day] = match.map(Number)
  const date = new Date(0)
  date.setUTCFullYear(year, month - 1, day)
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null
  return date.getTime() / DAY_MS
}

export const shortDate = (value: string) => value.replaceAll('-', '.')

export function fullDate(value: string): string | null {
  const day = dateDay(value)
  return day === null ? null : new Intl.DateTimeFormat('ko-KR', {
    dateStyle: 'full', timeZone: 'Asia/Seoul',
  }).format(new Date(day * DAY_MS))
}

export function deadline(value: string | null | undefined, baseDate: string) {
  const end = dateDay(value), base = dateDay(baseDate)
  if (end === null || base === null) {
    return { label: value?.trim() || '일정 미정', tone: 'rolling', group: 1, order: 0 }
  }
  const days = end - base
  if (days < 0) return { label: '접수 마감', tone: 'closed', group: 2, order: -days }
  return { label: days === 0 ? 'D-Day' : `D-${days}`, tone: days <= 7 ? 'urgent' : 'upcoming', group: 0, order: days }
}

export function nextKoreanMidnight(baseDate: string): number {
  return Date.parse(`${baseDate}T00:00:00+09:00`) + DAY_MS
}
