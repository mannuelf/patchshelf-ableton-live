export const closeWindowScript = `function closeWindow(how) {
  var message = { method: "close_and_send", params: [how] };
  var webkit = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.live;
  if (webkit) webkit.postMessage(message);
  else if (window.chrome && window.chrome.webview) window.chrome.webview.postMessage(message);
}
document.addEventListener("keydown", function (event) { if (event.key === "Escape") closeWindow("escape"); });`;
