const t = (key, ...subs) => chrome.i18n.getMessage(key, subs) || key;

for (const el of document.querySelectorAll("[data-i18n]")) el.textContent = t(el.dataset.i18n);

const $ = id => document.getElementById(id);

// Состояние пишет background.js (chrome.storage.local → status).
const VIEWS = {
   searching: { dot: "off", title: "stSearching", text: "stSearchingText", buttons: ["reconnect"] },
   connecting: { dot: "warn", title: "stConnecting", text: "stConnectingText", buttons: [] },
   asking: { dot: "warn", title: "stAsking", text: "stAskingText", buttons: [] },
   active: { dot: "ok", title: "stActive", text: "stActiveText", buttons: ["syncNow"] },
   off: { dot: "off", title: "stOff", text: "stOffText", buttons: ["enable"] },
   busy: { dot: "warn", title: "stBusy", text: "stBusyText", buttons: [] },
   noprofile: { dot: "warn", title: "stNoProfile", text: "stNoProfileText", buttons: [] },
};

function render(status) {
   const s = status || { state: "searching" };
   const view = VIEWS[s.state] || VIEWS.searching;
   $("dot").className = "dot " + view.dot;
   $("title").textContent = t(view.title);
   $("text").textContent = t(view.text, s.profile || "", s.browser || "");
   for (const id of ["enable", "syncNow", "reconnect"]) $(id).hidden = !view.buttons.includes(id);
}

chrome.storage.local.get("status").then(({ status }) => render(status));
chrome.storage.onChanged.addListener((changes, area) => {
   if (area === "local" && changes.status) render(changes.status.newValue);
});

for (const id of ["enable", "syncNow", "reconnect"]) {
   $(id).addEventListener("click", () => chrome.runtime.sendMessage({ type: id }));
}
