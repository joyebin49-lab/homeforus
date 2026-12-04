// Product display names and order; do not infer an individual notice's coverage
// from a regional office name or an ambiguous merged label.
export const REGION_ORDER: readonly string[] = [
  '전국', '서울특별시', '경기도', '인천광역시', '부산광역시', '대구광역시',
  '광주광역시', '대전광역시', '울산광역시', '세종특별자치시', '강원특별자치도',
  '충청북도', '충청남도', '전북특별자치도', '전라남도', '경상북도', '경상남도', '제주특별자치도',
]

export const REGION_ALIAS_MAP: Readonly<Record<string, string>> = {
  서울: '서울특별시', 서울시: '서울특별시',
  경기: '경기도',
  인천: '인천광역시', 인천시: '인천광역시',
  부산: '부산광역시', 부산시: '부산광역시',
  대구: '대구광역시', 대구시: '대구광역시',
  광주: '광주광역시',
  대전: '대전광역시', 대전시: '대전광역시',
  울산: '울산광역시', 울산시: '울산광역시',
  세종: '세종특별자치시', 세종시: '세종특별자치시',
  강원: '강원특별자치도', 강원도: '강원특별자치도',
  충북: '충청북도', 충남: '충청남도',
  전북: '전북특별자치도', 전라북도: '전북특별자치도',
  전남: '전라남도', 경북: '경상북도', 경남: '경상남도',
  제주: '제주특별자치도', 제주도: '제주특별자치도',
}

export function compareRegions(a: string, b: string): number {
  const rank = (value: string) => {
    const index = REGION_ORDER.indexOf(value)
    return index < 0 ? REGION_ORDER.length : index
  }
  return rank(a) - rank(b) || a.localeCompare(b, 'ko')
}

function normalizeSingleRegion(raw: string): string {
  const value = raw.normalize('NFC').trim().replace(/\s+/g, ' ').replace(/\s+외$/, '').trim()
  return Object.hasOwn(REGION_ALIAS_MAP, value) ? REGION_ALIAS_MAP[value] : value
}

export function normalizeRegion(raw: string): string {
  return [...new Set(raw.split(/[·,;/]/).map(normalizeSingleRegion).filter(Boolean))]
    .sort(compareRegions).join(' · ')
}

export function regionTags(raw: string): string[] {
  const normalized = normalizeRegion(raw)
  return normalized ? normalized.split(' · ') : []
}

export function regionOptions(values: readonly string[]): string[] {
  return [...new Set(values.flatMap(regionTags))].sort(compareRegions)
}

export function matchesRegion(raw: string, selectedRegion: string): boolean {
  return !selectedRegion || regionTags(raw).includes(normalizeRegion(selectedRegion))
}

// Verified against each LH notice's supply locations. See README for evidence.
// A global alias for 전남광주통합특별시 would incorrectly classify some notices.
const LH_NOTICE_REGIONS: Readonly<Record<string, string>> = {
  '2015122300020940': '광주광역시', // 광주각화
  '2015122300020886': '광주광역시', // 광주선운2
  '2015122300020919': '광주광역시', // 광주첨단
  '2015122300020887': '광주광역시 · 전라남도', // 광주우산·영광단주
  '2015122300020838': '대구광역시 · 경상북도', // 대구경북 청년매입임대
}

export function normalizeNoticeRegion(raw: string, officialUrl: string): string {
  try {
    const url = new URL(officialUrl)
    const id = url.searchParams.get('panId') ?? ''
    if (url.hostname === 'apply.lh.or.kr' && Object.hasOwn(LH_NOTICE_REGIONS, id)) {
      return LH_NOTICE_REGIONS[id]
    }
  } catch { /* Missing/invalid URLs do not prevent ordinary normalization. */ }
  return normalizeRegion(raw)
}
