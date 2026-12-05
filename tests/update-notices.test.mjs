import test from 'node:test'
import assert from 'node:assert/strict'
import { candidates, eligible, mergeNotices, retainRecentClosed } from '../scripts/update-notices.mjs'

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
  assert.match(log.mock.calls.at(-1).arguments.join(' '), /공고 건너뜀 2 Gemini gemini-3.1-flash-lite: HTTP 429 quota exceeded/)
})

test('refresh reads the notice PDF and updates only the summaries once', async t => {
  const pdf = Buffer.from('%PDF-1.7\nfixture')
  const source = {
    PAN_ID: '123', PAN_NM: '청년 행복주택', PAN_SS: '공고중', CLSG_DT: '2026.12.31',
    DTL_URL: 'https://apply.lh.or.kr/notice?panId=123', CCR_CNNT_SYS_DS_CD: '03', SPL_INF_TP_CD: '010',
  }
  const prior = {공식신청_URL: source.DTL_URL, 필수준비물: '기타 필요 서류는 공식 공고문 확인 필요', 기준일: '2026-12-01'}
  const summary = {핵심자격_요약: ['자격'], 필수준비물: ['재학증명서 (해당자)'], 임대조건_혜택: '조건', 세부안내_주의사항: '안내'}
  const requests = t.mock.method(globalThis, 'fetch', async (url, options) => {
    const {hostname, pathname} = new URL(url)
    if (hostname === 'apis.data.go.kr') return Response.json([{resHeader: [{SS_CODE:'Y'}], dsAhflInfo: [
      {AHFL_URL:'/map.pdf', AHFL_NM:'평면도.pdf'}, {AHFL_URL:'/download/1', AHFL_NM:'입주자모집공고문.pdf'},
    ]}])
    if (hostname === 'apply.lh.or.kr') {
      assert.equal(pathname, '/download/1')
      return new Response(pdf)
    }
    const parts = JSON.parse(options.body).contents[0].parts
    assert.ok(JSON.parse(options.body).generationConfig.responseJsonSchema.required.includes('pdfReadable'))
    assert.deepEqual(parts[1].inlineData, {mimeType:'application/pdf', data:pdf.toString('base64')})
    return Response.json({candidates:[{finishReason:'STOP', content:{parts:[{text:JSON.stringify({...summary, pdfReadable:true})}]}}]})
  })
  const {notices} = await mergeNotices([prior], [source,source], undefined, {refreshIncomplete:true})
  assert.deepEqual(notices, [{...prior, 핵심자격_요약:'자격', 필수준비물:'재학증명서 (해당자)', 임대조건_혜택:'조건', 세부안내_주의사항:'안내'}])
  assert.equal(requests.mock.callCount(), 3)
})

test('HWP-only, invalid downloads and unreadable PDF responses fall back with a reason', async t => {
  const log = t.mock.method(console, 'warn', () => {})
  const summary = {핵심자격_요약:['공식 공고문 확인 필요'], 필수준비물:['공식 공고문 확인 필요'], 임대조건_혜택:'조건', 세부안내_주의사항:'안내'}
  let mode
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const host = new URL(url).hostname
    if (host === 'apis.data.go.kr') return Response.json([{resHeader:[{SS_CODE:'Y'}], dsAhflInfo:[
      {AHFL_URL:'https://apply.lh.or.kr/file', AHFL_NM: '공고문.' + (mode === 'hwp' ? 'hwp' : 'pdf')},
    ]}])
    if (host === 'apply.lh.or.kr') return new Response(mode === 'html' ? '<html>' : '%PDF-1.4')
    if (JSON.parse(options.body).contents[0].parts.length === 2) {
      return Response.json({error:{message:'The document has no pages'}}, {status:400})
    }
    return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(summary)}]}}]})
  })
  const row = {PAN_ID:'7', PAN_NM:'청년 행복주택', PAN_SS:'공고중', CLSG_DT:'2026.12.31',
    DTL_URL:'https://apply.lh.or.kr/notice?panId=7', CCR_CNNT_SYS_DS_CD:'03', SPL_INF_TP_CD:'010'}
  for (mode of ['hwp','html','unreadable']) {
    const {notices, failed} = await mergeNotices([], [row])
    assert.equal(failed, 0)
    assert.equal(notices[0].필수준비물, '공식 공고문 확인 필요')
    const refreshed = await mergeNotices(notices, [row], undefined, {refreshIncomplete:true})
    assert.equal(refreshed.notices[0], notices[0])
  }
  const messages = log.mock.calls.map(c => c.arguments.join(' ')).join('\n')
  assert.match(messages, /PDF 미첨부\/추출 불가 7 .*HWP/)
  assert.match(messages, /PDF 헤더 없음/)
  assert.match(messages, /document has no pages/)
})

test('retention keeps five newest visible closures and every non-closed row in original order', () => {
  const row = (title, end) => ({공고명: title, 접수마감일: end, 지역: '서울'})
  const rows = [
    row('예전', '2026-11-01'), row('상시', '상시모집'), row('당일', '2026-12-05'),
    row('미래', '2026-12-06'), row('미정', ''), row('잘못된 날짜', '2026-11-31'),
    row('수원', '2026-12-04'), row('[정정공고] 수원', '2026-12-04'),
    row('가', '2026-12-03'), row('나', '2026-12-02'), row('다', '2026-12-01'),
    row('마', '2026-11-30'), row('동일 마감일', '2026-11-30'),
  ]
  const retained = retainRecentClosed(rows, '2026-12-05')
  assert.deepEqual(retained, rows.filter((_, i) => ![0, 6, 12].includes(i)))
  assert.deepEqual(retainRecentClosed(retained, '2026-12-05'), retained)
})
