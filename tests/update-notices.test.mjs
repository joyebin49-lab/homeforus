import test from 'node:test'
import assert from 'node:assert/strict'
import { candidates, eligible, mergeNotices } from '../scripts/update-notices.mjs'

test('append valid new LH notices once, preserving existing records and isolating failures', async () => {
  const existing = [{공고명:'민간 공고', 공식신청_URL:'https://example.org/'},
    {공고명:'기존 LH', 공식신청_URL:'https://apply.lh.or.kr/a?panId=1&b=2'}]
  const row = id => ({PAN_ID:id, PAN_NM:'청년 행복주택', UPP_AIS_TP_CD:'06', PAN_SS:'접수중',
    DTL_URL:'https://apply.lh.or.kr/a?b=2&panId='+id, CLSG_DT:'2026.12.31', CNP_CD_NM:'서울'})
  const rows = [row('1'), {...row('2'), PAN_NM:'고령자 전용 행복주택'}, {...row('3'), PAN_SS:'접수마감'},
    row('4'), row('5'), row('5')]
  const calls = []
  const generate = async r => {
    calls.push(r.PAN_ID)
    if (r.PAN_ID === '4') return {}
    return {핵심자격_요약:['자격 A','자격 B'], 필수준비물:['서류 A'], 임대조건_혜택:'조건', 세부안내_주의사항:'안내'}
  }
  const result = await mergeNotices(existing, rows, generate)
  assert.deepEqual(calls, ['4','5'])
  assert.equal(result.failed, 1)
  assert.deepEqual(result.notices.slice(0,2), existing)
  assert.equal(result.notices.length, 3)
  assert.equal(result.notices[2].핵심자격_요약, '자격 A; 자격 B')
  assert.equal(result.notices[2].접수마감일,'2026-12-31')
  assert.equal(result.notices[2].지역,'서울특별시')
  await mergeNotices(result.notices,[row('5')],generate)
  assert.deepEqual(calls,['4','5'])
})

test('Gemini structured response is saved only after successful completion', async t => {
  const summary = { 핵심자격_요약: ['청년'], 필수준비물: ['공고문 확인'], 임대조건_혜택: '조건', 세부안내_주의사항: '안내' }
  const fetchMock = t.mock.method(globalThis, 'fetch', async (url, request) => {
    assert.equal(new URL(url).hostname, 'generativelanguage.googleapis.com')
    const body = JSON.parse(request.body)
    assert.equal(body.generationConfig.responseMimeType, 'application/json')
    assert.deepEqual(body.generationConfig.responseJsonSchema.required, Object.keys(summary))
    const finishReason = fetchMock.mock.callCount() === 0 ? 'MAX_TOKENS' : 'STOP'
    return Response.json({ candidates: [{ finishReason, content: { parts: [
      { thought: true, text: 'thought' }, { text: JSON.stringify(summary) },
    ] } }] })
  })
  const rows = ['1', '2'].map(id => ({
    PAN_ID: id, PAN_NM: '청년 행복주택', PAN_SS: '접수중',
    DTL_URL: 'https://apply.lh.or.kr/a?panId=' + id, CLSG_DT: '2026.12.31',
  }))
  const result = await mergeNotices([], rows)
  assert.equal(result.failed, 1)
  assert.deepEqual(result.notices.map(n => [n.PAN_ID, n.핵심자격_요약]), [['2', '청년']])
})

test('pages through both statuses and rental codes even with short pages and missing totals', async t => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async url => {
    const params = url.searchParams
    const group = params.get('UPP_AIS_TP_CD') + '-' + params.get('PAN_SS')
    const page = Number(params.get('PAGE'))
    calls.push([group, page])
    const total = group.startsWith('06') ? '2' : ''
    const dsList = page <= 2 ? [{PAN_ID: group + page, ALL_CNT: total}] : []
    return Response.json([{resHeader: [{SS_CODE: 'Y'}], dsList}])
  })
  const rows = await Array.fromAsync(candidates())
  assert.equal(rows.length, 8)
  for (const status of ['접수중', '공고중']) {
    for (const code of ['06', '13']) {
      const pages = calls.filter(([group]) => group === code + '-' + status).map(([, page]) => page)
      assert.deepEqual(pages, code === '06' ? [1, 2] : [1, 2, 3])
    }
  }
})

test('youth and mixed-audience rentals qualify in both categories', () => {
  for (const title of ['청년 매입임대', '기숙사형 청년주택', '행복주택', '전세 임대', '청년·고령자복지주택 입주자 모집']) {
    for (const code of ['06', '13']) {
      assert.ok(eligible({PAN_NM: title, PAN_SS: '공고중', UPP_AIS_TP_CD: code}), title)
    }
  }
  assert.ok(!eligible({PAN_NM: '고령자 전용 매입임대', PAN_SS: '접수중'}))
  assert.ok(!eligible({PAN_NM: '청년 상가', PAN_SS: '접수중'}))
})

test('provider errors identify the notice, request stage, HTTP status and reason', async t => {
  const log = t.mock.method(console, 'warn', () => {})
  t.mock.method(globalThis, 'fetch', async url => {
    const detail = new URL(url).hostname === 'apis.data.go.kr'
    return Response.json({error: {message: detail ? 'access denied' : 'quota exceeded'}}, {status: detail ? 403 : 429})
  })
  const row = {PAN_NM: '청년주택', PAN_SS: '공고중', CLSG_DT: '2026.12.31', DTL_URL: 'https://apply.lh.or.kr/a'}
  const result = await mergeNotices([], [
    {...row, PAN_ID: '1', CCR_CNNT_SYS_DS_CD: '03', SPL_INF_TP_CD: '010'},
    {...row, PAN_ID: '2'},
  ])
  assert.equal(result.failed, 2)
  assert.match(log.mock.calls[0].arguments.join(' '), /공고 건너뜀 1 LH 상세: HTTP 403 access denied/)
  assert.match(log.mock.calls[1].arguments.join(' '), /공고 건너뜀 2 Gemini gemini-3.1-flash-lite: HTTP 429 quota exceeded/)
})
