/* 편집기 미리보기 전용: 같은 출처의 부모 창(편집기)이 보낸 데이터만 그림 */
(function () {
  if (window.parent === window) return;
  window.addEventListener("message", function (e) {
    if (e.origin !== location.origin || e.source !== window.parent || !e.data || e.data.type !== "ab-preview") return;
    window.AiRBorN.render(document.getElementById("root"), e.data.page, { preview: !!e.data.work, media: e.data.media || {} });
  });
  window.parent.postMessage({ type: "ab-ready" }, location.origin);
})();
