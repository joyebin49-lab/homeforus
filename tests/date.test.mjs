import test from 'node:test'
import assert from 'node:assert/strict'
import { deadline, todayInKorea, shortDate, fullDate, dateDay, nextKoreanMidnight } from '../src/utils/date.ts'

test('before, on, and after deadline', () => {
  assert.equal(deadline('2026-12-05', '2026-12-04').label, 'D-1')
  assert.equal(deadline('2026-12-04', '2026-12-04').label, 'D-Day')
  assert.equal(deadline('2026-12-03', '2026-12-04').label, '접수 마감')
  assert.equal(deadline('2027-01-01', '2026-12-31').label, 'D-1')
  assert.equal(deadline('2028-03-01', '2028-02-28').label, 'D-2')
})

test('rolling, unknown, missing, and impossible dates are safe', () => {
  for (const value of ['상시모집', '수시모집', '별도 안내', '2026-02-30', '2026-13-01']) {
    const status = deadline(value, '2026-12-04')
    assert.equal(status.label, value)
    assert.equal(status.group, 1)
    assert.equal(status.order, 0)
    assert.equal(fullDate(value), null)
  }
  for (const value of [null, undefined, '', ' ']) {
    assert.equal(deadline(value, '2026-12-04').label, '일정 미정')
  }
  assert.equal(dateDay('2026-02-29'), null)
  assert.notEqual(dateDay('2028-02-29'), null)
  assert.equal(deadline('2026-12-04', 'invalid').label, '2026-12-04')
})

test('header and D-Day change together at Korean midnight', () => {
  const before = todayInKorea(new Date('2026-12-03T14:59:59.999Z'))
  const after = todayInKorea(new Date('2026-12-03T15:00:00.000Z'))
  assert.equal(shortDate(before), '2026.12.03')
  assert.equal(deadline('2026-12-04', before).label, 'D-1')
  assert.equal(shortDate(after), '2026.12.04')
  assert.equal(deadline('2026-12-04', after).label, 'D-Day')
  assert.equal(nextKoreanMidnight(before), Date.parse('2026-12-03T15:00:00Z'))
  assert.equal(todayInKorea(new Date('2026-12-31T15:00:00Z')), '2027-01-01')
})

test('timezone offsets and DST cannot change calendar day differences', () => {
  assert.equal(todayInKorea(new Date('2026-12-03T07:00:00-08:00')), '2026-12-04')
  assert.equal(deadline('2026-03-09', '2026-03-07').label, 'D-2')
  assert.equal(deadline('2026-11-02', '2026-10-31').label, 'D-2')
  assert.equal(fullDate('2026-12-04'), '2026년 12월 4일 금요일')
})

test('status styles and sorting retain active, rolling, closed order', () => {
  assert.equal(deadline('2026-12-11', '2026-12-04').tone, 'urgent')
  assert.equal(deadline('2026-12-12', '2026-12-04').tone, 'upcoming')
  assert.equal(deadline('2026-12-04', '2026-12-04').group, 0)
  assert.equal(deadline('상시모집', '2026-12-04').group, 1)
  assert.equal(deadline('2026-12-03', '2026-12-04').group, 2)
})
