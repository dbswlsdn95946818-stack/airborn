/* AiRBorN UI language (English default, Korean optional).
 * - 사용자가 직접 쓴 이름·소개·링크 제목은 번역하지 않음: t()는 화면 문구(아래 사전의 키)에만 쓴다.
 * - 선택한 언어는 localStorage "ab-lang" 에 저장. 주소에 ?lang=ko|en 이 있으면 그 값을 우선하고 저장.
 * - 사전의 키 = 한국어 원문. 영어 화면에서 키가 사전에 없으면 원문이 그대로 보인다(검사로 잡음). */
(function () {
  "use strict";
  var KEY = "ab-lang";
  var EN = {
    // ---- 공개 페이지 ----
    "내 페이지 만들기 · 로그인": "Create your page · Sign in",
    "페이지를 찾을 수 없습니다": "Page not found",
    "주소를 다시 확인해 주세요.": "Please check the address and try again.",
    "아직 공개되지 않았거나 없는 주소입니다. 내 페이지라면 편집 화면에서 '페이지 공개'를 켜고 저장하세요.": "This page isn't published yet, or the address doesn't exist. If it's yours, turn on “Publish page” in the editor and save.",
    "URL 필요": "URL needed",
    "링크를 추가하면 여기에 표시됩니다": "Your links will appear here",
    "dark · minimal · link pages": "dark · minimal · link pages",
    "언어": "Language",
    "JavaScript가 필요합니다.": "JavaScript is required.",
    "이동 중…": "Redirecting…",
    // ---- 공통 ----
    "불러오는 중…": "Loading…",
    "로그아웃": "Sign out",
    "내 페이지": "My page",
    "AiRBorN · 내 페이지 편집": "AiRBorN · Edit my page",
    "AiRBorN · 운영자": "AiRBorN · Admin",
    "운영자 콘솔": "Admin console",
    "실패: ": "Failed: ",
    "오류": "Error",
    "삭제": "Delete",
    "취소": "Cancel",
    "확인": "Confirm",
    "완료": "Done",
    "주소": "Address",
    "이름": "Name",
    "공개": "Public",
    "비공개": "Private",
    "주소 복사": "Copy address",
    "주소 복사됨": "Address copied",
    "복사됨": "Copied",
    "링크 복사": "Copy Link",
    "아직 설정되지 않았습니다 (Firebase 연결 전)": "Not set up yet (Firebase isn't connected).",
    "로그인 모듈을 불러오지 못했습니다: ": "Couldn't load the sign-in module: ",
    "모듈을 불러오지 못했습니다: ": "Couldn't load the app: ",
    "새로고침": "Refresh",
    "다른 계정으로 로그인": "Use a different account",
    "로그인한 계정: {email}": "Signed in as {email}",
    // ---- 앱 안 브라우저 ----
    "브라우저에서 열어 주세요": "Open this page in your browser",
    "카카오톡·인스타그램·틱톡 같은 앱 안의 화면에서는 Google이 보안 정책상 로그인을 허용하지 않습니다. Safari(아이폰)나 Chrome(안드로이드·PC)에서 이어서 진행하세요. 초대 정보는 주소에 담겨 있어 그대로 이어집니다.":
      "Google doesn't allow sign-in inside in-app browsers like KakaoTalk, Instagram or TikTok. Please continue in Safari (iPhone) or Chrome (Android, PC). Your invite is part of the link, so nothing is lost.",
    "브라우저로 열기": "Open in Browser",
    "링크를 복사했습니다. Safari나 Chrome 주소창에 붙여넣으세요.": "Link copied. Paste it into the address bar in Safari or Chrome.",
    "이 링크를 복사해 Safari나 Chrome에 붙여넣으세요": "Copy this link and paste it into Safari or Chrome",
    "아이폰: 화면의 ··· 또는 공유 버튼 → 'Safari로 열기'": "iPhone: tap ··· or the Share button → “Open in Safari”",
    "안드로이드: 오른쪽 위 ⋮ → '다른 브라우저로 열기'": "Android: tap ⋮ (top right) → “Open in browser”",
    "자동으로 열리지 않으면 '링크 복사'를 누른 뒤 Safari나 Chrome에 붙여넣으세요.": "If nothing opens, tap Copy Link and paste it into Safari or Chrome.",
    // ---- 로그인 ----
    "AiRBorN 초대": "You're invited to AiRBorN",
    "AiRBorN 링크 페이지": "AiRBorN link pages",
    "구글 계정으로 로그인하면 내 페이지를 만들고 휴대폰·PC에서 바로 수정할 수 있습니다.": "Sign in with Google to create your page and edit it from your phone or computer.",
    "Google로 로그인": "Continue with Google",
    "로그인 창이 차단됐습니다. 버튼을 다시 누르거나 이 사이트의 팝업을 허용해 주세요.": "The sign-in window was blocked. Tap the button again, or allow pop-ups for this site.",
    "로그인 창이 닫혔습니다. 다시 시도해 주세요.": "The sign-in window was closed. Please try again.",
    "인터넷 연결을 확인한 뒤 다시 시도해 주세요.": "Check your internet connection and try again.",
    "이 화면에서는 로그인할 수 없습니다. Safari나 Chrome에서 열어 주세요.": "Sign-in isn't available here. Please open this page in Safari or Chrome.",
    "로그인하지 못했습니다 ({code}). 다시 시도해 주세요.": "We couldn't sign you in ({code}). Please try again.",
    "운영자 로그인": "Admin sign-in",
    "운영자 권한이 없습니다": "You don't have admin access",
    "{email} 계정은 운영자 목록에 없습니다.": "{email} isn't on the admin list.",
    // ---- 가입·신청 ----
    "예: silvrki": "e.g. silvrki",
    "내 페이지 만들기": "Create your page",
    "페이지 신청": "Request a page",
    "초대 링크가 확인됐습니다. 이름과 주소를 정하면 바로 내 페이지가 만들어집니다. (이 초대 링크는 한 번만 쓸 수 있습니다)": "Your invite is valid. Choose a name and an address and your page is ready right away. (This invite link works once.)",
    "운영자가 승인하면 페이지가 만들어집니다.": "Your page will be created once an admin approves your request.",
    "이 초대 링크는 이미 사용됐습니다.": "This invite link has already been used.",
    "이 초대 링크는 만료됐습니다.": "This invite link has expired.",
    "이 초대 링크는 더 이상 사용할 수 없습니다.": "This invite link is no longer active.",
    "초대 링크를 확인하지 못했습니다. 인터넷 연결을 확인한 뒤 새로고침해 주세요.": "We couldn't check this invite. Check your connection and refresh the page.",
    "계정은 승인됐지만 페이지가 없습니다. 운영자에게 문의하세요.": "Your account is approved, but your page is missing. Please contact the admin.",
    "초대 링크를 확인할 수 없습니다. 주소가 잘리지 않았는지 확인해 주세요.": "We couldn't find this invite. Please check that the link wasn't cut off.",
    "아래로 신청하면 운영자 승인 후 페이지가 만들어집니다. 새 초대 링크가 필요하면 운영자에게 요청하세요.": "You can still request a page below — it will be created once an admin approves it. Or ask the admin for a new invite link.",
    "표시 이름": "Display name",
    "원하는 주소 (영문 소문자·숫자·-)": "Your address (lowercase letters, numbers, -)",
    "페이지 만들기": "Create page",
    "신청하기": "Send request",
    "주소는 영문 소문자·숫자·- 로 1~24자, 처음과 끝은 -가 아니어야 합니다": "Use 1–24 lowercase letters, numbers or hyphens, not starting or ending with a hyphen.",
    "이 주소는 시스템에서 쓰고 있어 고를 수 없습니다": "That address is reserved. Please pick another one.",
    "표시 이름을 입력하세요": "Please enter a display name.",
    "페이지를 만들지 못했습니다. 이 주소는 이미 쓰고 있습니다. 다른 주소로 다시 시도하세요.": "Couldn't create your page — that address is taken. Please try a different one.",
    "페이지를 만들지 못했습니다. 초대 링크가 방금 사용됐거나 만료됐습니다.": "Couldn't create your page — this invite link was just used or has expired.",
    "페이지를 만들지 못했습니다. 잠시 후 다시 시도하세요 ({code}).": "Couldn't create your page. Please try again in a moment ({code}).",
    "신청하지 못했습니다. 잠시 후 다시 시도하세요 ({code}).": "Couldn't send your request. Please try again in a moment ({code}).",
    "승인 대기 중": "Waiting for approval",
    "신청한 주소: {h}": "Requested address: {h}",
    "운영자가 승인하면 이 화면이 자동으로 편집 화면으로 바뀝니다. 창을 닫았다가 나중에 같은 계정으로 다시 로그인해도 됩니다.": "This screen switches to the editor automatically as soon as an admin approves you. You can also close it and sign in again later with the same account.",
    "승인됐습니다! 이제 페이지를 꾸밀 수 있습니다.": "You're approved! You can now set up your page.",
    "이용이 제한된 계정입니다": "This account is restricted",
    "페이지가 비공개 처리됐고 편집할 수 없습니다. 운영자에게 문의하세요.": "Your page is hidden and editing is turned off. Please contact the admin.",
    // ---- 편집기 ----
    "이미지를 읽을 수 없음": "Couldn't read the image",
    "이미지 파일만 가능": "Images only",
    "이미지가 너무 큽니다. 더 작은 사진을 써 주세요": "That image is too large. Please use a smaller photo.",
    "저장 안 된 변경": "Unsaved changes",
    "저장됨": "Saved",
    "https:// 로 시작하는 주소만 표시됩니다": "Only links starting with https:// are shown",
    "압축 중…": "Compressing…",
    "사진 선택": "Choose photo",
    "위로": "Move up",
    "아래로": "Move down",
    "'{title}' 를 삭제할까요?": "Delete “{title}”?",
    "링크": "link",
    "제목": "Title",
    "예: Instagram": "e.g. Instagram",
    " 코드": " code",
    "배경 이미지 어둡게": "Background dimming",
    "디자인": "Design",
    "색·배경·버튼은 자유롭게 바꿀 수 있습니다. 배치와 AiRBorN 표시는 템플릿으로 고정됩니다.": "Change colors, background and buttons as you like. The layout and the AiRBorN mark stay fixed.",
    "빠른 테마": "Quick themes",
    "배경 위": "Gradient top",
    "배경 아래": "Gradient bottom",
    "글자": "Text",
    "포인트": "Accent",
    "유리": "Glass",
    "채움": "Solid",
    "테두리": "Outline",
    "버튼 모양": "Button style",
    "둥근": "Rounded",
    "알약": "Pill",
    "각진": "Square",
    "버튼 모서리": "Button corners",
    "배경 빛 번짐": "Background glow",
    "배경 이미지 (선택)": "Background image (optional)",
    "운영자 편집 모드 · @{h}": "Admin editing · @{h}",
    "페이지 공개": "Publish page",
    "열기 ↗": "Open ↗",
    "처음이라면 3단계": "New here? 3 quick steps",
    "프로필 사진·이름·소개를 채웁니다": "Add your photo, name and a short bio",
    "+ 링크 추가로 SNS·음원 주소(https)를 넣습니다": "Use “+ Add link” for your socials and music (https links)",
    "맨 위 '페이지 공개'를 켜고 아래 저장을 누릅니다": "Turn on “Publish page” at the top, then tap Save",
    "오른쪽(휴대폰은 위 '미리보기' 탭)에 바로 보입니다. 색·버튼 모양은 아래 디자인에서 바꿉니다.": "Changes show up in the preview right away (on phones, use the Preview tab). Colors and buttons are under Design.",
    "프로필": "Profile",
    "소개": "Bio",
    "한두 줄 소개": "A line or two about you",
    "최대 200자": "Up to 200 characters",
    "대표 이미지": "Featured",
    "표시": "Show",
    "예: 최신 음원": "e.g. Latest release",
    "부제": "Subtitle",
    "눌렀을 때 이동할 주소 (선택)": "Link when tapped (optional)",
    "링크 ({n}/30)": "Links ({n}/30)",
    "+ 링크 추가": "+ Add link",
    "페이지 삭제·개인정보 안내": "Deleting your page & privacy",
    "비공개로 돌리면 글·링크는 즉시 숨겨지고, 사진과 공유 미리보기 카드는 몇 분 안에 공개 주소에서 지워집니다. 페이지·계정 삭제는 운영자에게 요청하세요.": "When you turn your page private, your text and links disappear immediately, and your photos and share preview are removed from the public address within a few minutes. To delete your page or account, ask the admin.",
    "삭제해도 지울 수 없는 곳: 이미 페이지를 본 사람의 브라우저 캐시, 카카오톡·검색엔진에 저장된 미리보기, 운영자가 보관한 암호화 백업 파일(복구용). 공개 저장소의 과거 기록에는 사용자 사진이 남지 않습니다.": "What deletion can't reach: browser caches of people who already viewed your page, previews saved by KakaoTalk or search engines, and the admin's encrypted backup files (kept for recovery). Your photos are never stored in the public code history.",
    "미리보기": "Preview",
    "편집": "Edit",
    "저장 · 바로 공개 반영": "Save · goes live instantly",
    "https 가 아닌 주소 {n}개는 페이지에 표시되지 않습니다. 그래도 저장할까요?": "{n} link(s) don't start with https and won't be shown on your page. Save anyway?",
    "저장 중…": "Saving…",
    "저장됨 · 공개 페이지에 바로 반영": "Saved · live on your page",
    "저장됨 · 비공개 상태": "Saved · page is private",
    "저장 실패: ": "Couldn't save: ",
    "페이지 없음": "No page",
    "불러오기 실패: ": "Couldn't load: ",
    "언어를 바꾸면 저장하지 않은 변경이 사라집니다. 계속할까요?": "Switching language will discard unsaved changes. Continue?",
    // ---- 운영자 ----
    "남은 이미지·공유 카드는 자동 반영 때 정리": "leftover images and share cards are cleaned up on the next auto-deploy",
    "백업 파일 형식이 올바르지 않습니다": "This backup file isn't in a valid format",
    "백업 암호가 틀렸거나 파일이 손상됐습니다": "Wrong backup password, or the file is damaged",
    "백업 암호를 정하세요 (8자 이상). 백업 파일은 이 암호로 잠깁니다. 잊으면 복구할 수 없습니다.": "Set a backup password (8+ characters). Backups are locked with it — if you forget it, they can't be restored.",
    "백업 암호(8자 이상)가 필요합니다 — 백업·복구 탭에서 정할 수 있습니다": "A backup password (8+ characters) is required — you can set one in the Backup tab",
    "확인을 위해 같은 암호를 한 번 더 입력하세요": "Enter the same password again to confirm",
    "두 암호가 다릅니다": "The passwords don't match",
    "AiRBorN 백업 파일이 아닙니다": "This isn't an AiRBorN backup file",
    "현황": "Overview",
    "대기 {n}": "Pending {n}",
    "승인됨 {n}": "Approved {n}",
    "중지 {n}": "Suspended {n}",
    "초대": "Invites",
    "백업·복구": "Backup",
    "해당하는 사용자가 없습니다.": "No users here.",
    "대기": "Pending",
    "승인됨": "Approved",
    "중지": "Suspended",
    "자동 반영": "Auto-deploy",
    "확인 중…": "Checking…",
    "코드 변경": "Code update",
    "예약": "Scheduled",
    "자동/수동 반영": "Auto/manual deploy",
    "진행 중": "Running",
    "성공": "Success",
    "실패": "Failed",
    "기록 ↗": "Log ↗",
    "반영 완료 · 마지막 반영 {t}": "Up to date · last deployed {t}",
    "미반영 변경 {n}분째 — 자동 반영이 멈췄을 수 있습니다 (감시기·토큰 확인, 급하면 아래 지금 반영)": "Changes waiting for {n} min — auto-deploy may have stopped (check the watcher and token; use Deploy now below if urgent)",
    "미반영 변경 있음 ({n}분 전 변경) · 보통 5~10분 안에 자동 반영 · 마지막 반영 {t}": "Changes waiting (changed {n} min ago) · usually deployed within 5–10 min · last deployed {t}",
    "최근 빌드 실패가 있습니다. 직전 배포는 그대로 유지됩니다. 기록을 눌러 원인을 확인하세요.": "A recent build failed. The previous version stays live. Open the log to see why.",
    "데이터가 비정상적으로 큰 페이지: ": "Pages with unusually large data: ",
    " — 확인 후 필요하면 이용 중지": " — check them and suspend if needed",
    "이미지로 열리지 않아 공개하지 않은 파일 {n}개": "{n} file(s) weren't valid images and were not published",
    "빌드 기록을 불러오지 못했습니다 (GitHub 조회 한도 또는 연결 문제)": "Couldn't load build history (GitHub rate limit or connection issue)",
    "전체 {total}명 · 대기 {p} · 승인됨 {a} (공개 {pub}) · 중지 {s}": "{total} users · {p} pending · {a} approved ({pub} public) · {s} suspended",
    "이름 · 이메일": "Name · Email",
    "상태": "Status",
    "마지막 수정": "Last updated",
    "(이름 없음)": "(no name)",
    "희망: {h}": "Requested: {h}",
    "내려감": "Taken down",
    "지금 반영": "Deploy now",
    "페이지 내용(링크·글·공개 여부)은 저장 즉시 반영됩니다. 사진·공유 미리보기 카드는 변경을 감지하면 자동으로 다시 만듭니다(보통 5~10분). 자동 반영이 멈췄거나 바로 지워야 할 때만 아래에서 Run workflow 를 누르세요 (GitHub 로그인 필요, 1~2분).": "Page content (links, text, visibility) updates the moment it's saved. Photos and share previews are rebuilt automatically when a change is detected (usually 5–10 min). Only if auto-deploy has stopped, or something must come down right now, press Run workflow below (GitHub sign-in required, 1–2 min).",
    "GitHub Actions 열기 ↗": "Open GitHub Actions ↗",
    "승인할 주소": "Address to approve",
    "승인 → 페이지 생성": "Approve → create page",
    "주소 형식 오류": "Invalid address format",
    "시스템 예약 주소입니다 (다른 주소로)": "That's a reserved address — choose another",
    "이미 쓰이는 주소입니다": "That address is already taken",
    "@{h} 승인": "@{h} approved",
    "거절 (중지 목록으로)": "Decline (moves to Suspended)",
    "{url} · {state}": "{url} · {state}",
    " · 중지됨": " · suspended",
    "페이지 ↗": "Page ↗",
    "대리 편집": "Edit as admin",
    "비공개로": "Make private",
    "공개로": "Make public",
    "이용 중지": "Suspend",
    "@{h} 를 중지할까요? 공개 페이지가 내려가고 편집이 막힙니다.": "Suspend @{h}? Their public page will come down and editing will be blocked.",
    "다시 허용": "Restore access",
    "대기로 되돌리기": "Move back to pending",
    "{name} 계정 정보와 @{h} 페이지를 삭제합니다. 되돌리려면 백업 파일이 필요합니다. 먼저 백업을 내려받고 진행할까요?": "This deletes {name}'s account and the @{h} page. Undoing it requires a backup. Download a backup first and continue?",
    "삭제됨 · 백업 저장 · ": "Deleted · backup saved · ",
    "누구에게 (메모)": "Who is it for? (note)",
    "동료 초대": "Invite a collaborator",
    "초대 링크는 1회용 사전 승인입니다. 받은 사람이 구글로 로그인해 주소를 정하면 운영자 승인 없이 바로 페이지가 만들어집니다. 먼저 연 사람이 쓰게 되니 한 사람에게만 보내고, 사용 후 아래 목록에서 누가 썼는지 확인하세요.": "An invite link is a one-time pre-approval: whoever signs in with Google through it and picks an address gets a page right away, no approval needed. The first person to use it claims it, so send it to one person only and check below who used it.",
    "메모": "Note",
    "유효 기간(일)": "Valid for (days)",
    "초대 링크 만들기": "Create invite link",
    "초대 링크 복사됨": "Invite link copied",
    "삭제된 계정": "deleted account",
    "사용됨 · ": "Used · ",
    "취소됨": "Revoked",
    "만료": "Expired",
    "유효 · {d}까지 · 1회용": "Valid until {d} · one-time",
    "이 백업 파일의 암호를 입력하세요": "Enter the password for this backup file",
    "{file} ({at}) 에서 문서 {n}개를 복구합니다. 같은 ID의 현재 데이터는 덮어씁니다. 복구 직전 현재 상태를 백업 파일로 먼저 내려받습니다. 계속할까요?": "Restore {n} documents from {file} ({at})? Current data with the same IDs will be overwritten. A backup of the current state is downloaded first. Continue?",
    "복구 완료 — 문서 {n}개": "Restored — {n} documents",
    "복구 실패: ": "Restore failed: ",
    "백업": "Backup",
    "사용자 {u}명 · 페이지 {p}개 · 이메일·사진·초대 코드를 포함한 전체를 백업 암호로 잠근 파일 하나로 내려받습니다. 계정 삭제·복구·변환 직전에도 자동으로 같은 방식으로 받습니다.": "{u} users · {p} pages. Downloads everything — including emails, photos and invite codes — as one file locked with your backup password. The same kind of backup is also downloaded automatically before any deletion, restore or migration.",
    "지금 백업 내려받기": "Download backup now",
    "백업 파일 저장됨": "Backup saved",
    "복구": "Restore",
    "백업 파일을 고르면 그 시점의 데이터로 되돌립니다. 백업 이후에 새로 생긴 문서는 지우지 않습니다.": "Choose a backup file to roll data back to that point. Documents created after the backup are not removed.",
    "백업 파일로 복구": "Restore from backup",
    "데이터 구조 v2 변환": "Data format v2 migration",
    "이미지를 페이지 안에 저장한 예전 형식 {n}개 ({list}). 변환하면 이미지가 따로 저장돼 무료 전송량을 아낍니다. 변환 전 자동 백업합니다.": "{n} page(s) still store images inside the page ({list}). Migrating stores images separately and saves free-tier bandwidth. A backup is made first.",
    "모든 페이지가 최신 형식입니다.": "All pages are up to date.",
    "v2 로 변환": "Migrate to v2",
    "변환 완료 — {n}개": "Migrated — {n}",
    "변환 실패: ": "Migration failed: ",
    "8자 이상": "8+ characters",
    "백업 암호": "Backup password",
    "한 번 더": "Once more",
    "백업 암호 확인": "Confirm backup password",
    "이번 접속 동안 백업 암호 사용 중": "Backup password set for this session",
    "아직 정하지 않음 (백업할 때 물어봅니다)": "Not set yet (you'll be asked when backing up)",
    "백업 파일 안의 이메일·사진·초대 코드를 이 암호로 잠급니다 (AES-256). 암호는 어디에도 저장되지 않습니다. 잊으면 그 백업은 복구할 수 없으니 따로 적어 두세요.": "Emails, photos and invite codes inside backups are locked with this password (AES-256). It isn't stored anywhere — if you forget it, that backup can't be restored, so write it down somewhere safe.",
    "이 암호로 설정": "Use this password",
    "8자 이상으로 정하세요": "Use at least 8 characters",
    "설정됨 · 이번 접속 동안 사용": "Set · used for this session",
    "@silvrki 이전 완료. 기존 SILVER LAKE 주소는 그대로 유지됩니다.": "@silvrki has been migrated. The original SILVER LAKE address stays as it is.",
    "SILVER LAKE 가져오기": "Import SILVER LAKE",
    "기존 SILVER LAKE 링크 페이지를 내 계정 소유의 @silvrki 페이지로 만듭니다.": "Creates an @silvrki page owned by your account from the existing SILVER LAKE link page.",
    "@silvrki 만들기": "Create @silvrki"
  };

  function readLang() {
    var q = null;
    try { q = new URLSearchParams(location.search).get("lang"); } catch (e) {}
    if (q === "ko" || q === "en") { try { localStorage.setItem(KEY, q); } catch (e) {} return q; }
    try { var s = localStorage.getItem(KEY); if (s === "ko" || s === "en") return s; } catch (e) {}
    return "en";
  }
  var lang = readLang();
  document.documentElement.lang = lang;

  function t(key, vars) {
    var s = lang === "en" && Object.prototype.hasOwnProperty.call(EN, key) ? EN[key] : key;
    if (vars) s = s.replace(/\{(\w+)\}/g, function (m, n) { return vars[n] != null ? String(vars[n]) : m; });
    return s;
  }
  function setLang(l) {
    try { localStorage.setItem(KEY, l); } catch (e) {}
    var u = new URL(location.href); u.searchParams.delete("lang");
    location.replace(u.toString());
  }
  /** 언어 전환 버튼 (현재가 영어면 "한국어", 한국어면 "English") */
  function toggle(className) {
    var b = document.createElement("button");
    b.type = "button"; b.className = className || "ab-lang"; b.id = "ab-lang";
    b.textContent = lang === "en" ? "한국어" : "English";
    b.setAttribute("aria-label", lang === "en" ? "한국어로 보기" : "View in English");
    b.addEventListener("click", function () {
      if (typeof window.ABbeforeLang === "function" && !window.ABbeforeLang()) return;
      setLang(lang === "en" ? "ko" : "en");
    });
    return b;
  }
  /** 정적 HTML: data-i18n 이 붙은 요소의 원문을 번역 */
  function applyStatic(rootEl) {
    var els = (rootEl || document).querySelectorAll("[data-i18n]");
    for (var i = 0; i < els.length; i++) {
      var el = els[i], k = el.getAttribute("data-i18n") || el.textContent.trim();
      el.setAttribute("data-i18n", k); el.textContent = t(k);
    }
    if (document.title && EN[document.title]) document.title = t(document.title);
  }
  window.ABi18n = { t: t, lang: function () { return lang; }, setLang: setLang, toggle: toggle, applyStatic: applyStatic, _dict: EN };
  // 스크립트는 body 끝에서 불리므로 머리글 등은 이미 있음 → 바로 번역 (앱 안 브라우저가 바깥 브라우저로 넘기며
  // 문서 로딩을 끊어 DOMContentLoaded 가 안 오는 경우에도 번역되도록), 이후 생긴 요소는 DOMContentLoaded 때 한 번 더
  applyStatic();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { applyStatic(); });
})();
