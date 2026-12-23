const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "journal-bord.js"), "utf8");
const topic = (title) => ({
  id: "1", title, author: "Coach", text: "Message",
  createdAt: "2026-12-20T11:22:56.534Z", replies: []
});
const githubResponse = (topics) => ({
  ok: true, status: 200,
  json: async () => ({ sha: "latest-sha", content: Buffer.from(JSON.stringify(topics)).toString("base64") })
});

function setup(fetch) {
  const timers = new Map();
  let nextTimer = 0;
  class Element {
    constructor(tag) {
      this.tag = tag;
      this.children = [];
      this.listeners = {};
      this.isConnected = true;
      this.textContent = "";
      this.value = "";
      this.className = "";
    }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    setAttribute() {}
    addEventListener(name, callback) { this.listeners[name] = callback; }
    focus() {}
  }
  const storage = new Map();
  const context = vm.createContext({
    VOLUNTEERS: [], GITHUB_OWNER: "owner", GITHUB_REPO: "repo",
    TOKEN_STORAGE_KEY: "token", activeProfile: "coachs",
    document: { baseURI: "https://example.test/structureglobale/", createElement: (tag) => new Element(tag) },
    sessionStorage: {
      getItem: (key) => storage.get(key) || null,
      setItem: (key, value) => storage.set(key, value)
    },
    fetch, URL, AbortController, console: { warn() {}, error() {} },
    base64ToUtf8: (value) => Buffer.from(value, "base64").toString("utf8"),
    utf8ToBase64: (value) => Buffer.from(value).toString("base64"),
    setTimeout: (callback, delay) => {
      const id = ++nextTimer;
      timers.set(id, { callback, delay });
      return id;
    },
    clearTimeout: (id) => timers.delete(id)
  });
  vm.runInContext(source, context);
  const container = new Element("main");
  function runTimer(delay) {
    const timer = [...timers.entries()].find(([, value]) => value.delay === delay);
    assert.ok(timer, `un délai de ${delay} ms doit être programmé`);
    timers.delete(timer[0]);
    timer[1].callback();
  }
  function elements(root = container) {
    return [root, ...root.children.flatMap(elements)];
  }
  return { context, container, elements, runTimer, timers };
}

async function settle() {
  await new Promise((resolve) => setImmediate(resolve));
}

test("affiche la version publiée puis récupère automatiquement la version GitHub", async () => {
  const calls = [];
  const app = setup(async (url, options) => {
    calls.push({ url: String(url), options });
    if (calls.length === 1) throw new TypeError("NetworkError");
    if (calls.length === 2) return { ok: true, json: async () => [topic("Version publiée")] };
    return githubResponse([topic("Version récente")]);
  });
  app.context.renderSharedJournal(app.container);
  await settle();
  assert.ok(app.elements().some((element) => element.textContent === "Version publiée"));
  assert.match(app.elements().find((element) => element.className === "journal-status").textContent, /retard/);
  assert.match(calls[1].url, /journal-bord\.json\?actualisation=/);
  assert.equal(calls[1].options.cache, "no-store");

  app.runTimer(15000);
  await settle();
  assert.ok(app.elements().some((element) => element.textContent === "Version récente"));
  assert.equal(app.elements().find((element) => element.className === "journal-status").textContent, "");
  assert.equal(app.timers.size, 0);
});

test("réessaie automatiquement lorsque les deux sources sont indisponibles", async () => {
  let calls = 0;
  const app = setup(async () => {
    calls++;
    if (calls <= 2) throw new TypeError("NetworkError");
    return githubResponse([topic("Journal retrouvé")]);
  });
  app.context.renderSharedJournal(app.container);
  await settle();
  assert.match(app.elements().find((element) => element.className === "journal-status error").textContent, /tentative automatique/);
  app.runTimer(15000);
  await settle();
  assert.ok(app.elements().some((element) => element.textContent === "Journal retrouvé"));
});

test("ne remplace pas une lecture GitHub invalide par une version publiée", async () => {
  let calls = 0;
  const app = setup(async () => {
    calls++;
    return githubResponse([{ title: "invalide" }]);
  });
  app.context.renderSharedJournal(app.container);
  await settle();
  assert.equal(calls, 1);
  assert.ok(app.elements().some((element) => element.className === "journal-status error"));
});

test("une lecture avant écriture échoue sans utiliser la version publiée", async () => {
  let calls = 0;
  const app = setup(async () => {
    calls++;
    throw new TypeError("NetworkError");
  });
  await assert.rejects(app.context.readSharedJournal("token"), /Connexion au journal GitHub impossible/);
  assert.equal(calls, 1);
});

test("une réponse GitHub bloquée est interrompue au profit de la version publiée", async () => {
  let calls = 0;
  const app = setup(async (url, options) => {
    calls++;
    if (calls === 1) {
      return {
        ok: true,
        json: () => new Promise((resolve, reject) => {
          options.signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
        })
      };
    }
    return { ok: true, json: async () => [topic("Version publiée")] };
  });
  app.context.renderSharedJournal(app.container);
  await settle();
  app.runTimer(10000);
  await settle();
  assert.ok(app.elements().some((element) => element.textContent === "Version publiée"));
  assert.equal(calls, 2);
});

test("arrête les nouvelles tentatives après avoir quitté le journal", async () => {
  let calls = 0;
  const app = setup(async () => {
    calls++;
    throw new TypeError("NetworkError");
  });
  app.context.renderSharedJournal(app.container);
  await settle();
  app.container.children[0].isConnected = false;
  app.runTimer(15000);
  await settle();
  assert.equal(calls, 2);
});
