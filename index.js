// Auto Sender — Revenge/Bunny plugin. Plain JS, no build step.
// Commands (sent as normal messages, intercepted before they post):
//   !as set msg1 | msg2 | msg3
//   !as interval 3000
//   !as start
//   !as stop
//   !as list

(function () {
  const PREFIX = "!as";
  const DEFAULTS = {
    queue: ["Message one.", "Message two.", "Message three."],
    intervalMs: 5000,
    running: false,
    targetChannelId: null,
  };

  let timer = null;
  let cursor = 0;
  let unpatch = null;

  // Locate Discord internals via Metro module finder.
  function findModule(props) {
    const mods = window.__vendetta_metro?.findByProps?.(props)
      || window.bunny?.metro?.findByProps?.(props);
    return mods;
  }

  function loadSettings() {
    try {
      const raw = window.localStorage.getItem("auto-sender-settings");
      return raw ? { ...DEFAULTS, ...JSON.parse(raw) } : { ...DEFAULTS };
    } catch {
      return { ...DEFAULTS };
    }
  }

  function saveSettings(patch) {
    const next = { ...loadSettings(), ...patch };
    try {
      window.localStorage.setItem("auto-sender-settings", JSON.stringify(next));
    } catch {}
    return next;
  }

  function stopTimer() {
    if (timer) { clearInterval(timer); timer = null; }
  }

  function sendTick(channelId) {
    const s = loadSettings();
    if (!s.queue.length) return;
    const content = s.queue[cursor % s.queue.length];
    cursor += 1;
    const actions = findModule(["sendMessage", "receiveMessage"]);
    if (!actions) return;
    try {
      actions.sendMessage(channelId, { content }, undefined, {});
    } catch (e) {
      console.error("[auto-sender] send failed", e);
    }
  }

  function start(channelId) {
    stopTimer();
    cursor = 0;
    const s = saveSettings({ running: true, targetChannelId: channelId });
    sendTick(channelId);
    timer = setInterval(() => {
      const cur = loadSettings();
      if (!cur.running || !cur.targetChannelId) { stopTimer(); return; }
      sendTick(cur.targetChannelId);
    }, Math.max(1000, s.intervalMs));
    console.log("[auto-sender] started in", channelId, "every", s.intervalMs, "ms");
  }

  function stop() {
    stopTimer();
    saveSettings({ running: false });
    console.log("[auto-sender] stopped");
  }

  function handle(content, channelId) {
    if (typeof content !== "string" || !content.startsWith(PREFIX)) return false;
    const body = content.slice(PREFIX.length).trim();
    const [verb, ...rest] = body.split(/\s+/);
    switch ((verb || "").toLowerCase()) {
      case "start": start(channelId); return true;
      case "stop": stop(); return true;
      case "list": {
        const s = loadSettings();
        console.log("[auto-sender] queue:\n" + s.queue.map((m, i) => `${i + 1}. ${m}`).join("\n"));
        return true;
      }
      case "set": {
        const msgs = rest.join(" ").split("|").map(x => x.trim()).filter(Boolean);
        if (msgs.length) { saveSettings({ queue: msgs }); cursor = 0; }
        return true;
      }
      case "interval": {
        const ms = Number(rest[0]);
        if (Number.isFinite(ms) && ms >= 1000) saveSettings({ intervalMs: ms });
        return true;
      }
      default: return true;
    }
  }

  function patch() {
    const actions = findModule(["sendMessage", "receiveMessage"]);
    if (!actions) { console.warn("[auto-sender] MessageActions not found"); return; }

    const original = actions.sendMessage;
    actions.sendMessage = function (channelId, message, ...args) {
      const content = message && message.content;
      if (handle(content, channelId)) {
        // Command matched — swallow it, don't post to the channel.
        return Promise.resolve();
      }
      return original.call(this, channelId, message, ...args);
    };
    unpatch = () => { actions.sendMessage = original; };
    console.log("[auto-sender] patched MessageActions.sendMessage");
  }

  // Revenge/Bunny plugin entrypoint.
  window.__auto_sender_plugin__ = {
    onLoad() {
      console.log("[auto-sender] loaded. use !as start | stop | list | set | interval");
      patch();
    },
    onUnload() {
      stop();
      if (unpatch) unpatch();
      unpatch = null;
      delete window.__auto_sender_plugin__;
      console.log("[auto-sender] unloaded");
    },
  };
})();