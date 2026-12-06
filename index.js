// Auto Sender — Revenge/Bunny plugin. Plain JS. No build step.
// Commands: !as set msg1 | msg2 | msg3   /   !as start   /   !as stop   /   !as list   /   !as interval 3000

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

  // Locate Discord's Metro module finder across Revenge/Bunny variants.
  function getFinder() {
    if (typeof window.findByProps === "function") return window.findByProps;
    if (typeof window.metro?.findByProps === "function") return window.metro.findByProps;
    if (typeof window.bunny?.metro?.findByProps === "function") return window.bunny.metro.findByProps;
    if (typeof window.__vendetta_metro?.findByProps === "function") return window.__vendetta_metro.findByProps;
    return null;
  }

  function findModule(...props) {
    const finder = getFinder();
    if (!finder) {
      console.warn("[auto-sender] Metro finder not found. Are you inside Revenge/Bunny?");
      return null;
    }
    // findByProps takes separate string arguments, not an array.
    return finder(...props);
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

    const actions = findModule("sendMessage", "editMessage");
    if (!actions || typeof actions.sendMessage !== "function") {
      console.warn("[auto-sender] sendMessage function not found.");
      return;
    }

    try {
      // Discord signature: sendMessage(channelId, message, promise, options)
      actions.sendMessage(channelId, { content }, undefined, {});
      console.log("[auto-sender] sent:", content);
    } catch (e) {
      console.error("[auto-sender] send failed:", e);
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
        console.log("[auto-sender] queue set to", msgs.length, "messages");
        return true;
      }
      case "interval": {
        const ms = Number(rest[0]);
        if (Number.isFinite(ms) && ms >= 1000) { saveSettings({ intervalMs: ms }); console.log("[auto-sender] interval set to", ms); }
        return true;
      }
      default: return true;
    }
  }

  // Direct monkey-patch: wrap MessageActions.sendMessage.
  function patch() {
    const actions = findModule("sendMessage", "editMessage");
    if (!actions || typeof actions.sendMessage !== "function") {
      console.warn("[auto-sender] cannot patch: MessageActions.sendMessage not found.");
      return;
    }

    const original = actions.sendMessage.bind(actions);
    actions.sendMessage = function (channelId, message, ...args) {
      const content = message && message.content;
      if (handle(content, channelId)) {
        // Command matched — swallow it, don't post.
        return Promise.resolve();
      }
      return original(channelId, message, ...args);
    };

    unpatch = () => { actions.sendMessage = original; };
    console.log("[auto-sender] patched MessageActions.sendMessage successfully.");
  }

  window.__auto_sender_plugin__ = {
    onLoad() {
      console.log("[auto-sender] loaded. commands: !as start | stop | list | set | interval");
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