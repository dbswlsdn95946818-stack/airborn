/**
 * AiRBorN 자동 반영 감시기 (Google Apps Script, 운영자 구글 계정에서 5분마다 실행)
 *
 * 하는 일: 공개 화면에 영향 있는 변경(meta/changes.at)이 배포본(build.json.changeAtMs)보다 새로우면
 *          GitHub 빌드를 1번 부른다. 바뀐 게 없으면 아무것도 하지 않는다.
 * 비용: Firestore 읽기 1회 + GitHub Pages 파일 1회 / 5분 (하루 288회). 무료 한도 안.
 * 토큰: 스크립트 속성 GITHUB_TOKEN (airborn 저장소 하나, Actions 읽기·쓰기만 허용한 fine-grained 토큰).
 *
 * 처음 한 번: 메뉴에서 setup 실행 → 권한 승인. 이후는 자동.
 */
const REPO = 'dbswlsdn95946818-stack/airborn';
const SITE = 'https://dbswlsdn95946818-stack.github.io/airborn/';
const CHANGES = 'https://firestore.googleapis.com/v1/projects/airborn-2eb41/databases/(default)/documents/meta/changes';
const RETRY_MIN = 12;  // 빌드를 부른 뒤 이 시간 안에는 다시 부르지 않음 (빌드 대기). 실패했으면 이후 다시 부름
const DAILY_MAX = 40;  // 하루 빌드 요청 상한 (변경 표시를 일부러 반복 기록해도 무료 한도를 지킴)

function check() {
  const P = PropertiesService.getScriptProperties();
  try { return check_(P); } catch (e) { return log_(P, '오류: ' + e); }
}

function check_(P) {
  const now = Date.now();
  P.setProperty('LAST_CHECK', new Date(now).toISOString());
  const c = UrlFetchApp.fetch(CHANGES, { muteHttpExceptions: true });
  if (c.getResponseCode() === 404) return log_(P, '변경 기록 없음');
  if (c.getResponseCode() !== 200) return log_(P, 'Firestore 응답 ' + c.getResponseCode());
  const at = ((JSON.parse(c.getContentText()).fields || {}).at || {}).timestampValue;
  if (!at) return log_(P, '변경 기록 형식 이상');
  const changeMs = Date.parse(at.replace(/(\.\d{3})\d+Z$/, '$1Z'));
  let builtMs = 0;
  const b = UrlFetchApp.fetch(SITE + 'build.json?t=' + now, { muteHttpExceptions: true, headers: { 'Cache-Control': 'no-cache' } });
  if (b.getResponseCode() === 200) builtMs = JSON.parse(b.getContentText()).changeAtMs || 0;
  if (builtMs && builtMs >= changeMs) return log_(P, '반영 완료');
  const last = Number(P.getProperty('LAST_DISPATCH') || 0);
  if (now - last < RETRY_MIN * 60000) return log_(P, '빌드 대기 중');
  const day = new Date(now).toISOString().slice(0, 10);
  const count = P.getProperty('DAY') === day ? Number(P.getProperty('DAY_COUNT') || 0) : 0;
  if (count >= DAILY_MAX) return log_(P, '오늘 빌드 요청 상한(' + DAILY_MAX + ') 도달 — 내일 다시 / 급하면 운영자 콘솔의 지금 반영');
  const token = P.getProperty('GITHUB_TOKEN');
  if (!token) return log_(P, 'GITHUB_TOKEN 없음 — 스크립트 속성에 넣어 주세요');
  const r = UrlFetchApp.fetch('https://api.github.com/repos/' + REPO + '/actions/workflows/pages.yml/dispatches', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    payload: JSON.stringify({ ref: 'main' })
  });
  if (r.getResponseCode() === 204) {
    P.setProperty('LAST_DISPATCH', String(now)); P.setProperty('DAY', day); P.setProperty('DAY_COUNT', String(count + 1));
    return log_(P, '빌드 요청함');
  }
  return log_(P, 'GitHub 응답 ' + r.getResponseCode() + ' (토큰 만료·권한 확인): ' + r.getContentText().slice(0, 120));
}

function log_(P, msg) { P.setProperty('LAST_RESULT', new Date().toISOString() + ' ' + msg); console.log(msg); return msg; }

/** 처음 한 번 실행: 5분 트리거 설치 (중복 설치 방지) + 즉시 1회 확인 */
function setup() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'check').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('check').timeBased().everyMinutes(5).create();
  return check();
}

/** 상태 보기: 실행 기록 대신 마지막 결과를 확인할 때 */
function status() {
  const P = PropertiesService.getScriptProperties();
  const s = { lastCheck: P.getProperty('LAST_CHECK'), lastResult: P.getProperty('LAST_RESULT'),
              lastDispatch: P.getProperty('LAST_DISPATCH') ? new Date(Number(P.getProperty('LAST_DISPATCH'))).toISOString() : null,
              token: P.getProperty('GITHUB_TOKEN') ? '있음' : '없음', triggers: ScriptApp.getProjectTriggers().length };
  console.log(JSON.stringify(s)); return s;
}
