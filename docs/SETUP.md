# AiRBorN — Firebase 연결 (운영자 1회, 약 10분)

평소 쓰는 Chrome에서 진행하세요. 비용 0원이고, 카드 등록은 필요 없습니다.

## 1. 프로젝트 만들기
1. https://console.firebase.google.com → **프로젝트 추가** → 이름 `airborn`
2. Google 애널리틱스: **사용 안 함** → 만들기

## 2. 로그인 켜기
1. 왼쪽 **빌드 → Authentication → 시작하기**
2. **로그인 방법 → Google → 사용 설정** → 지원 이메일 선택 → 저장
3. **설정 → 승인된 도메인 → 도메인 추가** → `dbswlsdn95946818-stack.github.io`

## 3. 데이터베이스 만들기
1. **빌드 → Firestore Database → 데이터베이스 만들기**
2. 위치: `asia-northeast3 (서울)` → **프로덕션 모드** → 만들기
3. **규칙** 탭 → 전체를 지우고 → 운영자가 보내준 규칙(운영자 이메일이 들어간 버전)을 붙여넣기 → **게시**

## 4. 웹 앱 설정값 받기
1. 프로젝트 개요 옆 톱니 → **프로젝트 설정 → 일반 → 내 앱 → 웹(</>)** → 앱 닉네임 `airborn-web` → 등록
2. 화면에 나오는 `firebaseConfig` 의 `apiKey`, `authDomain`, `projectId`, `appId` 4개를 `site/config.js` 에 넣습니다
   (이 값들은 공개돼도 안전합니다. 실제 보안은 3번의 규칙이 담당합니다)

## 5. 확인
- `https://dbswlsdn95946818-stack.github.io/airborn/admin/` → 운영자 이메일로 로그인 → "SILVER LAKE 가져오기"
- `https://dbswlsdn95946818-stack.github.io/airborn/edit/` → 내 페이지 편집
