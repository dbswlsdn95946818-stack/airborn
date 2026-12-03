/* i18n 검사: 화면 코드의 T("…") 키가 모두 영어 사전에 있는지 + 사전 값에 한글이 남지 않았는지 + 자리표시자 일치 */
const fs = require("fs"), path = require("path");
global.window = {}; global.document = { documentElement: {}, readyState: "complete", querySelectorAll: () => [], title: "" };
global.location = { search: "", href: "http://x/" }; global.localStorage = { getItem: () => null, setItem() {} };
require(path.join(__dirname, "../site/i18n.js")); require(path.join(__dirname, "../site/i18n-app.js"));
const D = window.ABi18n._dict; let fail = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fail++; console.log("FAIL", m); } };
for (const f of ["site/edit/edit.js", "site/admin/admin.js", "site/app.js", "site/render.js", "site/store.js"]) {
  const s = fs.readFileSync(path.join(__dirname, "..", f), "utf8");
  for (const m of s.matchAll(/\b(?:T|tr)\("((?:[^"\\]|\\.)*)"/g)) ok(Object.prototype.hasOwnProperty.call(D, m[1]), `${f}: 사전에 없음 → ${m[1]}`);
  // 코드(주석 제외)에 번역 안 된 한글 문자열이 남아 있는지
  s.split("\n").forEach((l, i) => { const code = l.replace(/\/\/.*$/, ""); if (/^\s*(\/\*|\*)/.test(l)) return;
    const bare = code.replace(/\b(?:T|tr)\("(?:[^"\\]|\\.)*"/g, ""); ok(!/["'`][^"'`]*[가-힣][^"'`]*["'`]/.test(bare), `${f}:${i + 1} 번역 안 된 한글 → ${l.trim().slice(0, 80)}`); });
}
for (const [k, v] of Object.entries(D)) {
  ok(!/[가-힣]/.test(v), `영어 값에 한글: ${k}`);
  const ph = s => (s.match(/\{\w+\}/g) || []).sort().join();
  ok(ph(k) === ph(v), `자리표시자 불일치: ${k}`);
}
// 기본 언어 = 영어, 저장값 우선
ok(window.ABi18n.lang() === "en", "기본 언어 영어");
ok(window.ABi18n.t("Google로 로그인") === "Continue with Google", "번역 동작");
ok(window.ABi18n.t("링크 ({n}/30)", { n: 3 }) === "Links (3/30)", "자리표시자 치환");
console.log(`i18n ${n - fail}/${n}`); process.exit(fail ? 1 : 0);
