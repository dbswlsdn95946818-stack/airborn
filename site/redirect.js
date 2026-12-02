/* /airborn/<handle>/ 처럼 아직 정적 페이지가 없는 주소 → /airborn/?u=<handle> 로 이동 */
(function () {
  var m = location.pathname.match(/^\/airborn\/([a-z0-9-]{1,24})\/?$/i);
  location.replace("/airborn/" + (m ? "?u=" + m[1].toLowerCase() : ""));
})();
