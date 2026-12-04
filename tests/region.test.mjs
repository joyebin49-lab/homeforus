import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  REGION_ORDER, REGION_ALIAS_MAP, normalizeRegion, regionOptions,
  matchesRegion, normalizeNoticeRegion, regionTags,
} from '../src/utils/region.ts'
import { readExcelNotices } from '../scripts/notice-files.mjs'

test('all aliases and standard region names normalize idempotently', () => {
  for (const [alias, expected] of Object.entries(REGION_ALIAS_MAP)) {
    assert.equal(normalizeRegion(alias), expected)
    assert.equal(normalizeRegion(`  ${alias}  외 `), expected)
    assert.equal(normalizeRegion(normalizeRegion(alias)), expected)
  }
  for (const region of REGION_ORDER) assert.equal(normalizeRegion(region), region)
  assert.equal(normalizeRegion('대구광역시 외'), '대구광역시')
  assert.equal(normalizeRegion('서울'.normalize('NFD')), '서울특별시')
})

test('options deduplicate aliases, ignore blanks and use the exact product order', () => {
  const expected = ['전국', '서울특별시', '경기도', '인천광역시', '부산광역시', '대구광역시',
    '광주광역시', '대전광역시', '울산광역시', '세종특별자치시', '강원특별자치도',
    '충청북도', '충청남도', '전북특별자치도', '전라남도', '경상북도', '경상남도', '제주특별자치도']
  assert.deepEqual(regionOptions([...expected].reverse().concat(['서울', '서울시', '경기', '', '  '])), expected)
  assert.deepEqual(regionOptions(['인천', '서울', '서울특별시', '경기도', '서울시']),
    ['서울특별시', '경기도', '인천광역시'])
})

test('unknown regions are preserved and sorted in Korean after standard options', () => {
  const unknown = ['해외', '공고문 확인', '광주시', '전남광주통합특별시']
  assert.deepEqual(regionOptions([...unknown, '서울', '전국']),
    ['전국', '서울특별시', ...unknown.toSorted((a, b) => a.localeCompare(b, 'ko'))])
  assert.equal(normalizeRegion('  공고문   확인  '), '공고문 확인')
  assert.equal(normalizeRegion('광주시'), '광주시') // Do not confuse Gyeonggi's city with Gwangju.
  assert.equal(normalizeRegion('constructor'), 'constructor')
  assert.equal(normalizeRegion(''), '')
})

test('single-region filters include aliases without substring matches', () => {
  assert.equal(matchesRegion('서울', '서울특별시'), true)
  assert.equal(matchesRegion('서울시', '서울특별시'), true)
  assert.equal(matchesRegion('광주시', '광주광역시'), false)
  assert.equal(matchesRegion('경기도', '서울특별시'), false)
  assert.equal(matchesRegion('전국', '서울특별시'), false)
  assert.equal(matchesRegion('', ''), true)
})

test('multi-region tags appear under both filters and as individual options', () => {
  assert.equal(normalizeRegion('전남 / 광주, 광주광역시'), '광주광역시 · 전라남도')
  assert.deepEqual(regionTags('경북 · 대구'), ['대구광역시', '경상북도'])
  const raw = '광주광역시 · 전라남도'
  assert.equal(matchesRegion(raw, '광주광역시'), true)
  assert.equal(matchesRegion(raw, '전라남도'), true)
  assert.equal(matchesRegion(raw, '경기도'), false)
  assert.deepEqual(regionOptions([raw, '광주', '전남']), ['광주광역시', '전라남도'])
})

const lhUrl = id => `https://apply.lh.or.kr/lhapply/apply/wt/wrtanc/selectWrtancInfo.do?panId=${id}`
test('ambiguous LH labels resolve per verified notice, not by a blanket alias', () => {
  for (const id of ['2015122300020940', '2015122300020886', '2015122300020919']) {
    assert.equal(normalizeNoticeRegion('전남광주통합특별시', lhUrl(id)), '광주광역시')
  }
  assert.equal(normalizeNoticeRegion('전남광주통합특별시', lhUrl('2015122300020887')), '광주광역시 · 전라남도')
  assert.equal(normalizeNoticeRegion('대구광역시 외', lhUrl('2015122300020838')), '대구광역시 · 경상북도')
  assert.equal(normalizeNoticeRegion('전남광주통합특별시', lhUrl('unknown')), '전남광주통합특별시')
  assert.equal(normalizeNoticeRegion('서울', 'not a URL'), '서울특별시')
  assert.equal(normalizeNoticeRegion('서울', lhUrl('2015122300020887').replace('apply.lh.or.kr', 'example.org')), '서울특별시')
})

test('curated Excel input is normalized through the shared ingestion utility', () => {
  const notices = readExcelNotices()
  assert.deepEqual(regionOptions(notices.map(n => n.지역)), ['전국', '서울특별시'])
  for (const n of notices) assert.equal(n.지역, normalizeNoticeRegion(n.지역, n.공식신청_URL))
})

test('all current notices have standard tags and remain reachable by every assigned region', () => {
  const notices = JSON.parse(readFileSync(new URL('../src/data/notices.json', import.meta.url), 'utf8'))
  const options = regionOptions(notices.map(n => n.지역))
  for (const n of notices) {
    assert.equal(n.지역, normalizeNoticeRegion(n.지역, n.공식신청_URL))
    for (const tag of regionTags(n.지역)) {
      assert.ok(REGION_ORDER.includes(tag), tag)
      assert.ok(options.includes(tag))
      assert.equal(matchesRegion(n.지역, tag), true)
    }
  }
  assert.equal(notices.filter(n => matchesRegion(n.지역, '서울특별시')).length, 3)
  assert.equal(notices.filter(n => matchesRegion(n.지역, '광주광역시')).length, 4)
  assert.equal(notices.filter(n => matchesRegion(n.지역, '전라남도')).length, 1)
  assert.equal(notices.filter(n => matchesRegion(n.지역, '경상북도')).length, 3)
})
