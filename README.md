# 청년 주거 혜택 한눈에 보기

엑셀의 `청년 주택 공고` 시트를 읽어 만든 React·TypeScript 웹 앱입니다. Vite, Tailwind CSS, lucide-react를 사용합니다.

## 로컬 실행

Node.js 22.12 이상과 npm을 준비한 뒤 이 폴더에서 실행합니다.

```sh
npm install
npm run dev
```

터미널에 표시되는 로컬 주소를 브라우저에서 엽니다.

## 엑셀 갱신

프로젝트 폴더의 `youth_housing_data.xlsx`를 수정하고 저장한 다음 실행합니다.

```sh
npm run convert
```

다른 위치의 엑셀 원본을 계속 관리한다면 경로를 직접 지정할 수 있습니다.

```powershell
npm run convert -- "C:\Users\조예빈\Desktop\AI와 언어학\youth_housing_data.xlsx"
```

스크립트는 첫 행에서 지정된 10개 열을 이름으로 찾고 완전히 빈 행을 건너뜁니다. 날짜는 연-월-일 형식으로 정규화하며, 잘못된 날짜나 누락된 열이 있으면 해당 위치를 알려줍니다. 변환이 성공하면 `src/data/notices.json`이 교체됩니다. 개발 서버에서는 변경 내용이 곧바로 반영됩니다.

## LH API로 갱신

프로젝트 루트의 `.env`에 `LH_API_KEY`를 설정한 뒤 `npm run fetch-lh`를 실행합니다. 한국 날짜 기준 최근 두 달의 청년·기숙사·행복주택·전세임대 관련 공고와 프로젝트의 원본 엑셀을 병합해 `src/data/notices.json`에 저장합니다. 공고명이나 상세 URL이 같으면 엑셀의 안내를 우선합니다. 마감된 공고도 포함하며, API 세부 유형이 상가·어린이집인 항목은 제외합니다. API 공고의 자격과 준비물은 유형별 표준 안내이며 실제 제출 대상과 양식은 각 공고문을 기준으로 합니다. 엑셀만 반영하려면 `npm run convert`를 실행하세요.

## 빌드

```sh
npm run build
npm run preview
```

빌드 명령은 TypeScript를 검사한 뒤 정적 웹 파일을 `dist/`에 생성합니다. 엑셀을 갱신한 뒤 배포용 파일에도 반영하려면 다시 빌드하세요.

## 화면의 날짜와 체크리스트

- 헤더의 기준일과 카드·상세 D-Day 및 정렬은 하나의 `baseDate`(한국 시간 오늘)를 공유합니다. KST 자정과 탭 복귀 시 함께 갱신됩니다. 엑셀의 기준일은 원본 데이터 기록으로만 보존합니다.
- 날짜 유틸은 `src/utils/date.ts`에 있으며 `Asia/Seoul` 연·월·일과 달력 날짜 차이를 사용합니다. 당일은 D-Day이며, 종료된 공고는 목록 뒤에 표시합니다. 날짜가 아닌 상태 라벨은 유지하고 누락된 날짜는 일정 미정으로 표시합니다.
- 현재 앱은 `createRoot`를 사용하는 클라이언트 렌더링 구조로 hydration을 수행하지 않습니다. SSR로 전환할 때는 서버의 `baseDate`를 직렬화해 클라이언트의 최초 상태로 전달해야 합니다.
- 날짜 단위 테스트: `npm test`. 타입 검사: `npx tsc --noEmit`. 프로덕션 빌드: `npm run build`.
- 상시모집의 개별 종료 시각과 조기 종료 조건은 세부 안내에서 확인할 수 있습니다.
- 준비물 체크 상태는 현재 브라우저에 공고별로 저장됩니다. 초기화는 선택한 공고에만 적용됩니다.

## 지역명과 필터

`src/utils/region.ts`의 `REGION_ALIAS_MAP`, `normalizeRegion`, `REGION_ORDER`를 공통으로 사용합니다. 드롭다운은 정규화된 지역 태그를 중복 제거하고 지정 순서로 정렬합니다. 알 수 없는 지역은 임의 추정하지 않고 보존하며 표준 지역 뒤에 한국어 순서로 표시합니다. 빈 값은 옵션에서 제외합니다. `광주시`는 경기도의 도시와 혼동할 수 있어 `광주광역시`의 별칭으로 처리하지 않습니다.

지역이 여러 개인 공고는 `광주광역시 · 전라남도`처럼 저장·표시하고, 각 지역 필터에서 조회됩니다. `전국`은 기존처럼 전국으로 분류된 공고만 선택하며, `지역 전체`는 모든 공고를 표시합니다. `지역`의 문자열 형식과 기존 엑셀 10개 열은 유지합니다.

엑셀은 `scripts/notice-files.mjs`의 `readExcelNotices`에서, LH API 병합 결과는 같은 파일의 `writeNotices`에서 정규화합니다. 화면에서도 같은 유틸을 사용하므로 약칭 데이터가 들어와도 옵션·필터·배지가 일치합니다. 수집 명령은 Node.js 22.12에서도 공통 TypeScript 유틸을 읽을 수 있도록 `--experimental-strip-types`를 사용합니다.

### 2026-12-04 데이터 점검 (48개 공고)

수정 전 고유 지역명 15개를 모두 확인했습니다. 엑셀 원본에는 `전국`, `서울` 두 값이 있습니다.

| 원본 지역 | 공고 수 | 정규화 결과 |
| --- | ---: | --- |
| 전국 | 1 | 전국 |
| 서울 | 2 | 서울특별시 |
| 서울특별시 | 1 | 서울특별시 |
| 경기도 | 10 | 경기도 |
| 인천광역시 | 5 | 인천광역시 |
| 대구광역시 외 | 1 | 대구광역시 · 경상북도 |
| 전남광주통합특별시 | 4 | 광주광역시 3건, 광주광역시 · 전라남도 1건 |
| 울산광역시 | 2 | 울산광역시 |
| 세종특별자치시 | 1 | 세종특별자치시 |
| 강원특별자치도 | 2 | 강원특별자치도 |
| 충청남도 | 1 | 충청남도 |
| 전북특별자치도 | 8 | 전북특별자치도 |
| 경상북도 | 2 | 경상북도 |
| 경상남도 | 7 | 경상남도 |
| 제주특별자치도 | 1 | 제주특별자치도 |

통합 명칭을 한 지역으로 일괄 치환하지 않습니다. 아래 LH 공고의 공급 위치를 확인하고 공고 ID별 보정표를 적용했습니다. 재수집 시에도 같은 보정이 적용됩니다. 새로 들어온 미확인 통합 명칭은 예외 지역으로 보존하므로 공급 위치 확인 후 보정표를 확장해야 합니다. 표기 기준은 이 프로젝트에서 요청한 `REGION_ORDER`입니다.

- [광주각화](https://apply.lh.or.kr/lhapply/apply/wt/wrtanc/selectWrtancInfo.do?panId=2015122300020940&ccrCnntSysDsCd=03&uppAisTpCd=06&aisTpCd=09&mi=1026): 북구 각화동 → 광주광역시
- [광주선운2](https://apply.lh.or.kr/lhapply/apply/wt/wrtanc/selectWrtancInfo.do?panId=2015122300020886&ccrCnntSysDsCd=03&uppAisTpCd=39&aisTpCd=42&mi=1026): 광산구 운수동 → 광주광역시
- [광주첨단](https://apply.lh.or.kr/lhapply/apply/wt/wrtanc/selectWrtancInfo.do?panId=2015122300020919&ccrCnntSysDsCd=03&uppAisTpCd=06&aisTpCd=10&mi=1026): 광산구 쌍암동·월계동 → 광주광역시
- [광주우산·영광단주](https://apply.lh.or.kr/lhapply/apply/wt/wrtanc/selectWrtancInfo.do?panId=2015122300020887&ccrCnntSysDsCd=03&uppAisTpCd=06&aisTpCd=10&mi=1026): 광산구 우산동 및 영광군 → 광주광역시 · 전라남도
- [대구경북 청년매입임대](https://apply.lh.or.kr/lhapply/apply/wt/wrtanc/selectWrtancInfo.do?panId=2015122300020838&ccrCnntSysDsCd=03&uppAisTpCd=13&aisTpCd=26&mi=1026): 공급정보에 대구와 경북 모두 포함 → 대구광역시 · 경상북도

검증: `npm test`는 별칭·중복 제거·고정 순서·예외 값·복수 지역 필터·공고별 보정·엑셀 입력·현재 데이터 일관성을 검사합니다. `npx tsc --noEmit`와 `npm run build`로 타입과 배포 빌드를 확인합니다.
