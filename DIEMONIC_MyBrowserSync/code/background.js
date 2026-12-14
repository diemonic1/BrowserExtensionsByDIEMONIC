// D!EMONIC | MyBrowser Sync — мост между закладками этого браузера и программой MyBrowser.
//
// Расширение само ничего не решает: оно подключается к MyBrowser по WebSocket (127.0.0.1), по запросу отдаёт
// дерево закладок (панель закладок и «Другие закладки») и выполняет присланные правки (создать, изменить,
// перенести, удалить). Сверку и объединение закладок делает MyBrowser. Правки, сделанные через chrome.bookmarks,
// браузер сам отправляет в свою облачную синхронизацию (Google, Яндекс), отдельно её вызывать не нужно.
//
// Сообщения (JSON):
//   расширение → MyBrowser: hello, tree, applied, request (включить синхронизацию), syncNow, ping
//   MyBrowser → расширение: status, getTree, apply, pong

const PORTS = [51827, 51828, 51829];
const PROTOCOL = 1;
const PING_MS = 20000;       // активный WebSocket не даёт service worker уснуть, пока идёт обмен
const TREE_DELAY_MS = 400;   // правки закладок пачкой (перетаскивание, импорт) — одно дерево
const OWN_EVENTS_MS = 300;   // события от своих же правок приходят чуть позже их завершения

let ws = null;
let connecting = null;
let pingTimer = 0;
let treeTimer = 0;
let applying = 0;
let quietUntil = 0;
let importing = false;
let state = "searching";

// ───────────────────────────── состояние для попапа ─────────────────────────────

async function setStatus(next) {
   state = next.state;
   await chrome.storage.local.set({ status: { ...next, at: Date.now() } });
}

async function installId() {
   const { installId } = await chrome.storage.local.get("installId");
   if (installId) return installId;
   const id = crypto.randomUUID();
   await chrome.storage.local.set({ installId: id });
   return id;
}

function browserName() {
   const brands = (navigator.userAgentData?.brands || []).map(b => b.brand);
   const ua = navigator.userAgent || "";
   const has = re => brands.some(b => re.test(b));
   if (has(/ya(ndex)?\s*browser/i) || /YaBrowser\//.test(ua)) return "Yandex Browser";
   if (has(/edge/i) || /Edg\//.test(ua)) return "Microsoft Edge";
   if (has(/opera/i) || /OPR\//.test(ua)) return "Opera";
   if (has(/brave/i) || navigator.brave) return "Brave";
   if (has(/vivaldi/i) || /Vivaldi\//.test(ua)) return "Vivaldi";
   if (has(/google chrome/i)) return "Google Chrome";
   return "Chromium";
}

// ───────────────────────────── подключение ─────────────────────────────

function tryPort(port) {
   return new Promise(resolve => {
      let done = false;
      const socket = new WebSocket(`ws://127.0.0.1:${port}/mybrowser-sync`);
      const finish = ok => {
         if (done) return;
         done = true;
         if (!ok) try { socket.close(); } catch { /* уже закрыт */ }
         resolve(ok ? socket : null);
      };
      socket.onopen = () => finish(true);
      socket.onerror = () => finish(false);
      socket.onclose = () => finish(false);
      setTimeout(() => finish(false), 3000);
   });
}

function connect() {
   if (ws && ws.readyState === WebSocket.OPEN) return Promise.resolve();
   if (connecting) return connecting;
   connecting = (async () => {
      try {
         for (const port of PORTS) {
            const socket = await tryPort(port);
            if (!socket) continue;
            attach(socket);
            return;
         }
         if (state !== "searching") await setStatus({ state: "searching" });
      } finally {
         connecting = null;
      }
   })();
   return connecting;
}

async function attach(socket) {
   ws = socket;
   socket.onmessage = e => onMessage(e.data);
   socket.onclose = () => {
      if (ws !== socket) return;
      ws = null;
      clearInterval(pingTimer);
      setStatus({ state: "searching" });
      setTimeout(connect, 5000);
   };
   socket.onerror = () => { /* за ним придёт onclose */ };
   clearInterval(pingTimer);
   pingTimer = setInterval(() => send({ type: "ping" }), PING_MS);
   await setStatus({ state: "connecting" });
   send({
      type: "hello",
      protocol: PROTOCOL,
      installId: await installId(),
      browser: browserName(),
      version: chrome.runtime.getManifest().version,
   });
}

function send(msg) {
   if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}

async function onMessage(data) {
   let msg;
   try { msg = JSON.parse(data); } catch { return; }
   switch (msg.type) {
      case "status":
         await setStatus({ state: msg.state, browser: msg.browser || "", profile: msg.profile || "" });
         break;
      case "getTree":
         await sendTree(msg.seq);
         break;
      case "apply": {
         const result = await applyOps(msg.ops || []);
         send({ type: "applied", seq: msg.seq, ...result });
         break;
      }
   }
}

// ───────────────────────────── закладки ─────────────────────────────

function convert(node) {
   if (node.url !== undefined) return { id: node.id, title: node.title || "", url: node.url };
   return { id: node.id, title: node.title || "", children: (node.children || []).map(convert) };
}

/** Панель закладок и «Другие закладки». Если у браузера два набора (свои и аккаунта), берём синхронизируемый. */
async function snapshot() {
   const [root] = await chrome.bookmarks.getTree();
   const roots = root.children || [];
   const pick = (type, index) =>
      roots.find(n => n.folderType === type && n.syncing) ||
      roots.find(n => n.folderType === type) ||
      (roots.some(n => n.folderType) ? null : roots[index]);
   const bar = pick("bookmarks-bar", 0);
   const other = pick("other", 1);
   return { bar: bar ? convert(bar) : null, other: other ? convert(other) : null };
}

async function sendTree(seq) {
   clearTimeout(treeTimer);
   if (!ws || ws.readyState !== WebSocket.OPEN) return;
   try {
      send({ type: "tree", seq: seq ?? 0, tree: await snapshot() });
   } catch (e) {
      console.warn("MyBrowser Sync: не удалось прочитать закладки", e);
   }
}

function scheduleTree() {
   if (applying || importing || Date.now() < quietUntil) return;
   if (state !== "active") {
      // Браузер разбудил service worker правкой закладки — подключиться; MyBrowser сам запросит дерево.
      connect();
      return;
   }
   clearTimeout(treeTimer);
   treeTimer = setTimeout(() => sendTree(0), TREE_DELAY_MS);
}

/**
 * Правки от MyBrowser по порядку. Родитель «tmp:<ключ>» — папка, созданная этой же пачкой.
 * Неудачная правка не прерывает остальные: её ключ уходит в failed, MyBrowser сам решает, что с ней делать.
 */
async function applyOps(ops) {
   applying++;
   const created = {};
   const failed = [];
   const ref = id => (typeof id === "string" && id.startsWith("tmp:") ? created[id.slice(4)] : id);
   try {
      for (const op of ops) {
         try {
            switch (op.op) {
               case "create": {
                  const parentId = ref(op.parent);
                  if (!parentId) throw new Error("parent not created");
                  const props = { parentId, index: op.index, title: op.title || "" };
                  if (op.url != null) props.url = op.url;
                  const node = await chrome.bookmarks.create(props);
                  created[op.key] = node.id;
                  break;
               }
               case "move":
                  await chrome.bookmarks.move(op.id, { parentId: ref(op.parent), index: op.index });
                  break;
               case "update":
                  await chrome.bookmarks.update(op.id, op.url != null ? { title: op.title, url: op.url } : { title: op.title });
                  break;
               case "remove":
                  await chrome.bookmarks.removeTree(op.id);
                  break;
            }
         } catch (e) {
            failed.push({ key: op.key || op.id, op: op.op, error: String(e?.message || e) });
         }
      }
   } finally {
      applying--;
      quietUntil = Date.now() + OWN_EVENTS_MS;
      // Пока применялись правки, вы могли что-то поменять сами — свежее дерево MyBrowser сверит.
      setTimeout(() => sendTree(0), OWN_EVENTS_MS + 50);
   }
   return { created, failed };
}

for (const ev of [chrome.bookmarks.onCreated, chrome.bookmarks.onRemoved, chrome.bookmarks.onChanged,
   chrome.bookmarks.onMoved, chrome.bookmarks.onChildrenReordered]) {
   ev.addListener(() => scheduleTree());
}
chrome.bookmarks.onImportBegan.addListener(() => { importing = true; });
chrome.bookmarks.onImportEnded.addListener(() => { importing = false; scheduleTree(); });

// ───────────────────────────── попап ─────────────────────────────

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
   (async () => {
      if (msg?.type === "reconnect") {
         if (ws) try { ws.close(); } catch { /* уже закрыт */ }
         ws = null;
         await connect();
      } else if (msg?.type === "enable") {
         await connect();
         send({ type: "request" });
      } else if (msg?.type === "syncNow") {
         await connect();
         send({ type: "syncNow" });
      }
      reply({ ok: true });
   })();
   return true;
});

// ───────────────────────────── запуск и переподключение ─────────────────────────────

chrome.alarms.get("reconnect", alarm => {
   if (!alarm) chrome.alarms.create("reconnect", { periodInMinutes: 0.5 });
});
chrome.alarms.onAlarm.addListener(a => { if (a.name === "reconnect") connect(); });
chrome.runtime.onStartup.addListener(() => connect());
chrome.runtime.onInstalled.addListener(() => connect());
connect();
