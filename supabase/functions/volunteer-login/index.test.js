const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { stripTypeScriptTypes } = require("node:module");
const path = require("node:path");

function makeHandler({ lookup = { data: "volunteer@example.test" }, signIn = {}, ip = true } = {}) {
  let handler;
  const calls = [];
  const source = stripTypeScriptTypes(fs.readFileSync(path.join(__dirname, "index.ts"), "utf8"))
    .replace(/^import .*;\s*/m, "");
  const context = {
    Response,
    console,
    Deno: {
      env: { get: (name) => ({
        SUPABASE_URL: "https://example.test",
        SUPABASE_SECRET_KEYS: JSON.stringify({ default: "sb_secret_test" })
      })[name] },
      serve: (fn) => { handler = fn; }
    },
    createClient: (_url, _key, options) => {
      calls.push(options);
      return {
        rpc: async () => lookup,
        auth: { signInWithPassword: async (credentials) => {
          calls.push(credentials);
          return signIn;
        } }
      };
    }
  };
  vm.runInNewContext(source, context);
  const request = (body) => new Request("https://example.test/login", {
    method: "POST",
    headers: { "content-type": "application/json", ...(ip ? { "cf-connecting-ip": "203.0.113.1" } : {}) },
    body: JSON.stringify(body)
  });
  return { handler, calls, request };
}

test("authentifie le compte associé et transmet l’IP pour la limitation des tentatives", async () => {
  const { handler, calls, request } = makeHandler({
    signIn: { data: { session: { access_token: "access", refresh_token: "refresh" } } }
  });
  const response = await handler(request({ name: "Test", password: "example-password" }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { access_token: "access", refresh_token: "refresh" });
  assert.equal(calls[1].global.headers["sb-forwarded-for"], "203.0.113.1");
  assert.equal(calls[2].email, "volunteer@example.test");
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("refuse un prénom non associé ou un mot de passe incorrect", async () => {
  const missing = makeHandler({ lookup: { data: null } });
  assert.equal((await missing.handler(missing.request({ name: "Test", password: "bad" }))).status, 401);
  assert.equal(missing.calls.length, 1);
  const bad = makeHandler({ signIn: { error: { status: 400 } } });
  const response = await bad.handler(bad.request({ name: "Test", password: "bad" }));
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "Prénom ou mot de passe incorrect." });
});

test("signale la limitation et refuse la connexion sans adresse IP fiable", async () => {
  const limited = makeHandler({ signIn: { error: { status: 429 } } });
  assert.equal((await limited.handler(limited.request({ name: "Test", password: "bad" }))).status, 429);
  const noIp = makeHandler({ ip: false });
  assert.equal((await noIp.handler(noIp.request({ name: "Test", password: "bad" }))).status, 503);
  assert.equal(noIp.calls.length, 0);
});
