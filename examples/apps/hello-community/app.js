(() => {
  const TEXT = {
    pt: {
      title: "Olá Comunidade",
      eyebrow: "APP DA COMUNIDADE",
      host: "anfitrião",
      guest: "convidado",
      connecting: "Carregando atividade…",
      count: "saudações",
      hello: "Dizer oi 👋",
      plus: "Somar +1 (anfitrião)",
      hint: "O anfitrião guarda o placar e repassa para todos.",
      role: "Anfitrião: {{name}} · {{count}} na sala",
      waiting: "Aguardando o app conectar…",
      helloLine: "{{name}} disse oi 👋",
      plusLine: "{{name}} somou +1",
      empty: "Ninguém mandou oi ainda.",
    },
    en: {
      title: "Hello Community",
      eyebrow: "COMMUNITY APP",
      host: "host",
      guest: "guest",
      connecting: "Loading activity…",
      count: "hellos",
      hello: "Say hi 👋",
      plus: "Add +1 (host)",
      hint: "The host keeps the score and shares it with everyone.",
      role: "Host: {{name}} · {{count}} in the room",
      waiting: "Waiting for the app to connect…",
      helloLine: "{{name}} said hi 👋",
      plusLine: "{{name}} added +1",
      empty: "Nobody said hi yet.",
    },
    es: {
      title: "Hola Comunidad",
      eyebrow: "APP DE LA COMUNIDAD",
      host: "anfitrión",
      guest: "invitado",
      connecting: "Cargando actividad…",
      count: "saludos",
      hello: "Decir hola 👋",
      plus: "Sumar +1 (anfitrión)",
      hint: "El anfitrión guarda el marcador y lo comparte con todos.",
      role: "Anfitrión: {{name}} · {{count}} en la sala",
      waiting: "Esperando a que la app se conecte…",
      helloLine: "{{name}} dijo hola 👋",
      plusLine: "{{name}} sumó +1",
      empty: "Nadie dijo hola todavía.",
    },
  };

  const app = {
    context: null,
    snapshot: null,
    port: null,
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    send(data) { this.port && this.port.postMessage({ type: "vertice-app:send", data }); },
    saveSnapshot(data) { this.port && this.port.postMessage({ type: "vertice-app:snapshot", data }); },
  };
  const listeners = new Set();
  app.emit = (message) => {
    for (const fn of [...listeners]) {
      try { fn(message); } catch (error) { console.error(error); }
    }
  };
  window.__verticeApp = app;

  window.addEventListener("message", (event) => {
    if (event.source !== window.parent || app.port) return;
    const message = event.data;
    if (!message || message.type !== "vertice-app:init") return;
    const port = event.ports && event.ports[0];
    if (!port) return;
    app.port = port;
    app.context = message.context;
    app.snapshot = message.snapshot == null ? null : message.snapshot;
    port.onmessage = (incoming) => {
      const data = incoming.data;
      if (!data || typeof data !== "object") return;
      if (data.type === "vertice-app:context") {
        app.context = data.context;
        if ("snapshot" in data) app.snapshot = data.snapshot;
        app.emit({ type: "context", context: app.context, snapshot: app.snapshot });
      } else if (data.type === "vertice-app:snapshot") {
        app.snapshot = data.snapshot;
        app.emit({ type: "snapshot", snapshot: app.snapshot });
      } else if (data.type === "vertice-app:event") {
        app.emit({ type: "event", from: data.from, data: data.data });
      }
    };
    port.start();
    app.emit({ type: "init", context: app.context, snapshot: app.snapshot });
  });

  const announce = () => {
    if (!app.port) window.parent.postMessage({ type: "vertice-app:ready" }, "*");
  };
  let attempts = 0;
  const readyTimer = setInterval(() => {
    if (app.port || attempts >= 12) { clearInterval(readyTimer); return; }
    attempts += 1;
    announce();
  }, 250);
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", announce, { once: true });
  else announce();

  const $ = (id) => document.getElementById(id);
  const root = {
    title: $("title"),
    role: $("role"),
    status: $("status"),
    count: $("count"),
    countLabel: $("count-label"),
    hello: $("hello"),
    plus: $("plus"),
    meta: $("meta"),
    feed: $("feed"),
  };
  let context = null;
  let isHost = false;
  let state = { count: 0, feed: [] };

  function locale() {
    const raw = String(context?.locale || "pt").toLowerCase();
    if (raw.startsWith("en")) return "en";
    if (raw.startsWith("es")) return "es";
    return "pt";
  }
  function t(key, vars = {}) {
    let value = (TEXT[locale()] || TEXT.pt)[key] || TEXT.pt[key] || key;
    for (const [name, replacement] of Object.entries(vars))
      value = value.replaceAll("{{" + name + "}}", String(replacement));
    return value;
  }
  function clean(value) {
    return value && typeof value === "object" && Number.isInteger(value.count) && Array.isArray(value.feed)
      ? { count: Math.max(0, value.count), feed: value.feed.slice(0, 6).map(String) }
      : null;
  }
  function broadcast() {
    if (!isHost) return;
    app.send({ kind: "state", state });
    app.saveSnapshot({ count: state.count, feed: state.feed });
  }
  function pushLine(line, increment = 0) {
    state = {
      count: state.count + increment,
      feed: [line, ...state.feed].slice(0, 6),
    };
    render();
    broadcast();
  }
  function myName() {
    return context?.you?.name || (isHost ? t("host") : t("guest"));
  }
  function clickHello() {
    if (!context) return;
    if (isHost) pushLine(t("helloLine", { name: myName() }), 1);
    else app.send({ kind: "hello", name: myName() });
  }
  function clickPlus() {
    if (!context || !isHost) return;
    pushLine(t("plusLine", { name: myName() }), 1);
  }

  root.hello.addEventListener("click", clickHello);
  root.plus.addEventListener("click", clickPlus);

  function render() {
    if (!context) {
      root.status.textContent = t("waiting");
      root.role.textContent = t("guest");
      root.hello.disabled = true;
      root.plus.disabled = true;
      return;
    }
    root.title.textContent = t("title");
    root.countLabel.textContent = t("count");
    root.hello.textContent = t("hello");
    root.plus.textContent = t("plus");
    root.status.textContent = t("hint");
    root.role.textContent = isHost ? t("host") : t("guest");
    root.meta.textContent = t("role", {
      name: context.hostName || "—",
      count: (context.participants || []).length,
    });
    root.count.textContent = String(state.count);
    root.hello.disabled = false;
    root.plus.disabled = !isHost;
    root.feed.replaceChildren();
    if (!state.feed.length) {
      const empty = document.createElement("li");
      empty.textContent = t("empty");
      root.feed.append(empty);
      return;
    }
    for (const line of state.feed) {
      const item = document.createElement("li");
      item.textContent = line;
      root.feed.append(item);
    }
  }

  app.on((message) => {
    if (message.type === "init") {
      context = message.context;
      isHost = Boolean(context.isHost);
      state = clean(message.snapshot) || { count: 0, feed: [] };
      render();
      if (isHost) broadcast();
      return;
    }
    if (message.type === "context") {
      context = message.context;
      const wasHost = isHost;
      isHost = Boolean(context.isHost);
      if (isHost && !wasHost) {
        state = clean(message.snapshot) || state;
        render();
        broadcast();
      } else {
        render();
      }
      return;
    }
    if (message.type === "snapshot") {
      if (!isHost) {
        const next = clean(message.snapshot);
        if (next) { state = next; render(); }
      }
      return;
    }
    if (message.type === "event") {
      const data = message.data;
      if (isHost && data && data.kind === "hello") {
        const name = String(data.name || t("guest")).slice(0, 40);
        pushLine(t("helloLine", { name }), 1);
      } else if (!isHost && data && data.kind === "state") {
        const next = clean(data.state);
        if (next) { state = next; render(); }
      }
    }
  });

  render();
})();
