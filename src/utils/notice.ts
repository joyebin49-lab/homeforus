import { dateDay } from './date.ts'
import { normalizeRegion } from './region.ts'

interface CorrectionNotice {
  공고명: string
  지역: string
  접수마감일?: string
  noticeDate?: string
  endDate?: string
  세부안내_주의사항?: string
}

// Remove only correction annotations, preserving recruitment dates, rounds,
// block numbers and eligibility qualifiers that distinguish separate notices.
const CORRECTION_MARKER = /\[\s*(?:['’]?(?:\d{4}|\d{2})[./-]\d{1,2}[./-]\d{1,2}\.?\s*)?정정(?:\s*공고)?\s*\]|\(\s*(?:['’]?(?:\d{4}|\d{2})[./-]\d{1,2}[./-]\d{1,2}\.?\s*)?정정(?:\s*공고)?\s*\)/g

// The curated Excel title abbreviates the same four complexes in the LH title.
const TITLE_ALIAS_MAP: Readonly<Record<string, string>> = {
  '서울삼전·강동천호·LH수서1·2 행복주택 예비입주자 모집':
    '서울삼전,강동천호,LH수서1,LH수서2 행복주택 예비입주자 모집공고',
}

export function normalizeNoticeTitle(raw: string): string {
  const title = raw.normalize('NFC').replace(CORRECTION_MARKER, ' ').replace(/\s+/g, ' ').trim()
  return Object.hasOwn(TITLE_ALIAS_MAP, title) ? TITLE_ALIAS_MAP[title] : title
}

export function isCorrectionNotice(title: string): boolean {
  // String.match does not retain the global regexp's lastIndex between calls.
  return title.normalize('NFC').match(CORRECTION_MARKER) !== null
}

function comparisonKey(notice: CorrectionNotice): string {
  return JSON.stringify([normalizeNoticeTitle(notice.공고명), normalizeRegion(notice.지역)])
}

function parsedDay(value: string | undefined): number | null {
  const raw = value?.trim() ?? ''
  const match = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})\.?$/.exec(raw)
    ?? /^(\d{4})(\d{2})(\d{2})$/.exec(raw)
  return match ? dateDay(`${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`) : null
}

function publicationDay(notice: CorrectionNotice): number | null {
  const legacyDate = /게시일\s+(\d{4}[-./]\d{1,2}[-./]\d{1,2})/.exec(notice.세부안내_주의사항 ?? '')?.[1]
  return parsedDay(notice.noticeDate) ?? parsedDay(legacyDate)
}

function isNewer(candidate: CorrectionNotice, previous: CorrectionNotice): boolean {
  // Prefer known publication dates. With no publication date, compare deadlines.
  // 기준일 is a data snapshot date, never the notice's publication date.
  const published = publicationDay(candidate) ?? -Infinity
  const previousPublished = publicationDay(previous) ?? -Infinity
  if (published !== previousPublished) return published > previousPublished
  const end = parsedDay(candidate.endDate) ?? parsedDay(candidate.접수마감일) ?? -Infinity
  const previousEnd = parsedDay(previous.endDate) ?? parsedDay(previous.접수마감일) ?? -Infinity
  return end > previousEnd
}

export function dedupeCorrectionNotices<T extends CorrectionNotice>(notices: readonly T[]): T[] {
  const corrections = new Map<string, number>()
  notices.forEach((notice, index) => {
    if (!isCorrectionNotice(notice.공고명)) return
    const key = comparisonKey(notice)
    const previous = corrections.get(key)
    if (previous === undefined || isNewer(notice, notices[previous])) corrections.set(key, index)
  })
  // Preserve order and object identity; groups without a correction stay intact.
  return notices.filter((notice, index) => {
    const winner = corrections.get(comparisonKey(notice))
    return winner === undefined || winner === index
  })
}

export function selectVisibleNotice<T>(notices: readonly T[], selectedKey: string, keyOf: (notice: T) => string): T | undefined {
  return notices.find(notice => keyOf(notice) === selectedKey) ?? notices[0]
}
