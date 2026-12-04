import { deadline } from './utils/date'

export interface Notice {
  공고명: string
  기관_유형: string
  지역: string
  접수마감일: string
  핵심자격_요약: string
  필수준비물: string
  임대조건_혜택: string
  세부안내_주의사항: string
  공식신청_URL: string
  기준일: string
  noticeDate?: string
}

export const listItems = (value: string) => value.split(';').map(s => s.trim()).filter(Boolean)
export const noticeKey = (n: Notice) => JSON.stringify([n.공고명, n.기관_유형, n.지역, n.공식신청_URL, n.접수마감일])

export function ordered(notices: Notice[], baseDate: string) {
  return [...notices].sort((a, b) => {
    const one = deadline(a.접수마감일, baseDate), two = deadline(b.접수마감일, baseDate)
    return one.group - two.group || one.order - two.order || a.공고명.localeCompare(b.공고명, 'ko')
  })
}
