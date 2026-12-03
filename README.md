# AiRBorN — 링크 페이지 플랫폼

SILVER LAKE 템플릿(다크·미니멀·몽환·차가운 톤) 위에서 여러 사용자가 각자 링크 페이지를 운영합니다.

| 주소 | 용도 |
|---|---|
| `/airborn/<이름>/` | 사용자 공개 페이지 |
| `/airborn/edit/` | 내 페이지 편집 (구글 로그인, 휴대폰 지원) |
| `/airborn/admin/` | 운영자 콘솔 (초대·승인·중지·대리 편집·백업/복구) |

## 권한
| | 일반 사용자 | 운영자 |
|---|---|---|
| 내 페이지 내용 (프로필 사진·이름·소개·대표 이미지·링크·순서·공개 여부) | ✅ | ✅ |
| 디자인 (프리셋·배경/글자/포인트 색·버튼·모서리·빛 번짐·배경 이미지) | ✅ | ✅ |
| 다른 사람 페이지 | ❌ | ✅ |
| 페이지 생성·주소 배정·승인·중지·초대·백업/복구 | ❌ | ✅ |
| AiRBorN 배지·푸터, 템플릿 구조 | ❌ | 코드 수정으로만 |

**AiRBorN 브랜드가 잠기는 방식**
- 브랜드는 템플릿 코드(`site/render.js`)에 고정돼 있고, 색도 고정색입니다. 사용자 데이터에는 브랜드 항목 자체가 없습니다.
- 보안 규칙(`firebase/firestore.rules`)이 허용된 필드 외의 저장을 거부합니다. 그래서 CSS나 HTML, 브랜드 문구를 끼워 넣을 수 없습니다.
- 이름·소개 등은 글자로만 표시됩니다. 링크는 https 주소만 표시됩니다.

## 구조
```
site/            공개 파일 (GitHub Pages)
  render.js      템플릿·브랜드 (모든 페이지 공통)
  app.js         공개 페이지: Firestore 에서 읽기 전용
  store.js       편집기·운영자: Firebase 로그인·저장
  edit/ admin/   편집기, 운영자 콘솔
  seed/          SILVER LAKE 이전 데이터
firebase/firestore.rules   보안 규칙 (운영자 이메일은 Firebase 콘솔에만 넣음, 이 파일은 자리표시자)
tools/build_site.py        사용자별 정적 페이지 + 공유 미리보기 생성 (Actions 가 15분마다 실행)
tests/verify.py            자동 검증
docs/SETUP.md              Firebase 연결 방법
docs/OPERATIONS.md         운영 안내 (주소·초대·편집·무료 한도·복구)
```

## 검증
- `python tests/verify.py` → `tests/report.md` (199개, 언어·앱 안 브라우저·가입 상태 포함)
- 실서버 검증 → `tests/live_rules_report.md` (권한 58개 + 방문자 13개 + 정적 파일·악성 입력·백업/복구)
- 실사용 검증 키트(체크리스트·동료 안내문·문제 기록표): Claude 문서 "AiRBorN 실사용 검증 키트"
