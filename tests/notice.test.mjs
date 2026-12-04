import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dedupeCorrectionNotices, normalizeNoticeTitle, isCorrectionNotice, selectVisibleNotice } from '../src/utils/notice.ts'
import { normalizeNoticeRegion, matchesRegion } from '../src/utils/region.ts'

const notice = (id, title, fields = {}) => ({
  id, 공고명: title, 지역: '서울특별시', 접수마감일: '2026-12-01', ...fields,
})
const ids = items => items.map(n => n.id)

test('original is removed regardless of input order; correction title remains intact', () => {
  const original = notice('original', '행복주택 모집')
  const corrected = notice('corrected', '[정정공고]행복주택 모집')
  for (const input of [[original, corrected], [corrected, original]]) {
    const result = dedupeCorrectionNotices(input)
    assert.deepEqual(ids(result), ['corrected'])
    assert.equal(result[0], corrected)
    assert.equal(result[0].공고명, '[정정공고]행복주택 모집')
  }
})

test('correction markers, dated annotations and repeated spaces normalize consistently', () => {
  for (const title of ['[정정공고]  행복주택 모집', '(정정공고) 행복주택 모집', '행복주택 모집(정정)',
    "[정정공고]('26.10.21. 정정) 행복주택 모집", '[정정공고](정정) 행복주택 모집']) {
    assert.equal(normalizeNoticeTitle(title), '행복주택 모집')
    assert.equal(isCorrectionNotice(title), true)
    assert.equal(isCorrectionNotice(title), true)
  }
  assert.equal(normalizeNoticeTitle('  행복주택   모집  '), '행복주택 모집')
  assert.equal(isCorrectionNotice('정정동 행복주택 모집'), false)
  assert.equal(normalizeNoticeTitle("[정정공고] 행복주택 모집 ('26.10.07. 공고)"), "행복주택 모집 ('26.10.07. 공고)")
})

test('latest publication wins even when the older correction has a later deadline', () => {
  const old = notice('old', '[정정공고] 행복주택 모집', { noticeDate: '2026-10-13', 접수마감일: '2026-12-30' })
  const latest = notice('latest', '(정정공고) 행복주택 모집', { noticeDate: '2026.10.21', 접수마감일: '2026-11-01' })
  assert.deepEqual(ids(dedupeCorrectionNotices([latest, old])), ['latest'])
  assert.deepEqual(ids(dedupeCorrectionNotices([old, latest])), ['latest'])
})

test('legacy publication dates in notes are used instead of snapshot dates', () => {
  const old = notice('old', '[정정공고] 행복주택 모집', { 기준일: '2026-12-30', 세부안내_주의사항: '접수마감 · 게시일 2026.10.13 · 안내' })
  const latest = notice('latest', '[정정공고] 행복주택 모집', { 기준일: '2026-11-25', 세부안내_주의사항: '접수마감 · 게시일 2026.10.21 · 안내' })
  assert.deepEqual(ids(dedupeCorrectionNotices([old, latest])), ['latest'])
})

test('deadline fallback, invalid dates and ties have deterministic behavior', () => {
  const old = notice('old', '[정정공고] 행복주택 모집', { 접수마감일: '2026-11-30' })
  const latest = notice('latest', '(정정) 행복주택 모집', { noticeDate: '2026-02-30', endDate: '20261202' })
  assert.deepEqual(ids(dedupeCorrectionNotices([old, latest])), ['latest'])
  const unknown = notice('unknown', '[정정공고] 행복주택 모집', { 접수마감일: '상시모집' })
  assert.deepEqual(ids(dedupeCorrectionNotices([unknown, old])), ['old'])
  assert.deepEqual(ids(dedupeCorrectionNotices([unknown, {...unknown, id: 'same'}])), ['unknown'])
  const dated = {...old, id: 'dated', noticeDate: '2026-10-01'}
  assert.deepEqual(ids(dedupeCorrectionNotices([latest, dated])), ['dated'])
})

test('region aliases match, while genuinely different regions remain separate', () => {
  const original = notice('original', '행복주택 모집')
  const corrected = notice('corrected', '[정정공고] 행복주택 모집', { 지역: '서울' })
  const other = notice('other', '행복주택 모집', { 지역: '경기' })
  assert.deepEqual(ids(dedupeCorrectionNotices([original, corrected, other])), ['corrected', 'other'])
})

test('normal notices, separate recruitment rounds and qualifiers remain untouched', () => {
  const normal = Object.freeze(notice('normal', '행복주택 모집'))
  const duplicate = Object.freeze({...normal, id: 'duplicate'})
  const differentRound = Object.freeze(notice('round', '[정정공고] 행복주택 2차 모집'))
  const differentBlock = Object.freeze(notice('block', '[정정공고] 행복주택 2단지 모집'))
  const input = Object.freeze([normal, duplicate, differentRound, differentBlock])
  assert.deepEqual(dedupeCorrectionNotices(input), input)
  assert.deepEqual(dedupeCorrectionNotices([]), [])
})

test('curated Seoul abbreviation matches the full LH title', () => {
  const original = notice('original', '서울삼전,강동천호,LH수서1,LH수서2 행복주택 예비입주자 모집공고')
  const corrected = notice('corrected', '서울삼전·강동천호·LH수서1·2 행복주택 예비입주자 모집(정정)', { 지역: '서울' })
  assert.deepEqual(ids(dedupeCorrectionNotices([original, corrected])), ['corrected'])
})

test('filter counts, pagination and stale selection use only deduplicated notices', () => {
  const original = notice('original', '행복주택 모집')
  const corrected = notice('corrected', '[정정공고] 행복주택 모집', { 지역: '서울' })
  const other = notice('other', '다른 공고', { 지역: '경기' })
  const deduped = dedupeCorrectionNotices([original, corrected, other])
  const filtered = deduped.filter(n => matchesRegion(n.지역, '서울특별시'))
  assert.equal(filtered.length, 1)
  assert.equal(Math.ceil(filtered.length / 1), 1)
  assert.equal(selectVisibleNotice(filtered, 'original', n => n.id), corrected)
  assert.equal(selectVisibleNotice(filtered, '', n => n.id), corrected)
  assert.equal(selectVisibleNotice([other], 'corrected', n => n.id), other)
  assert.equal(selectVisibleNotice([], 'original', n => n.id), undefined)
})

test('current 48 records reduce to 42: five originals and one old correction removed', () => {
  const raw = JSON.parse(readFileSync(new URL('../src/data/notices.json', import.meta.url), 'utf8'))
  const prepared = raw.map(n => ({...n, 지역: normalizeNoticeRegion(n.지역, n.공식신청_URL)}))
  const result = dedupeCorrectionNotices(prepared)
  const removed = prepared.filter(n => !result.includes(n))
  assert.equal(result.length, 42)
  assert.equal(removed.length, 6)
  assert.equal(removed.filter(n => isCorrectionNotice(n.공고명)).length, 1)
  const ids = result.map(n => new URL(n.공식신청_URL).searchParams.get('panId'))
  for (const id of ['2015122300021131', '2015122300021119', '2015122300021045', '2015122300020920', '2015122300020937']) assert.ok(ids.includes(id))
  assert.ok(!ids.includes('2015122300020904'))
  assert.deepEqual(dedupeCorrectionNotices(result), result)
})
