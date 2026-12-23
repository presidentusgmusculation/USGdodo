const test = require('node:test');
const assert = require('node:assert/strict');
const shared = require('./shared-history');

const data = {version: 1, sheets: [{
  name: 'Janvier 2027', month: '2027-01',
  entries: [{date: '2027-01-04', day: 'Lundi', shift: 'Matin', task: 'Nettoyage', person: 'Coach'}]
}]};
const normalized = {version: 2, sheets: data.sheets, additions: []};
const action = {id: 'action-1', date: '2027-01-05', shift: 'Matin', task: 'Action partagée', person: 'Coach'};

test('lit le fichier partagé et reconnaît son absence', async () => {
  const originalFetch = global.fetch;
  try {
    global.fetch = async () => ({
      ok: true, json: async () => ({sha: 'revision', content: Buffer.from(JSON.stringify(data)).toString('base64')})
    });
    assert.deepEqual(await shared.read(), {sha: 'revision', data: normalized});
    global.fetch = async () => ({status: 404});
    assert.deepEqual(await shared.read(), {sha: null, data: null});
  } finally {
    global.fetch = originalFetch;
  }
});

test('envoie la version précédente et conserve les caractères français', async () => {
  const originalFetch = global.fetch;
  try {
    global.fetch = async (url, options) => {
      assert.equal(options.method, 'PUT');
      assert.equal(options.headers.Authorization, 'Bearer jeton-test');
      const body = JSON.parse(options.body);
      assert.equal(body.sha, 'revision');
      assert.deepEqual(JSON.parse(Buffer.from(body.content, 'base64').toString('utf8')), normalized);
      return {ok: true, json: async () => ({content: {sha: 'nouvelle-revision'}})};
    };
    assert.equal(await shared.write('jeton-test', data, 'revision'), 'nouvelle-revision');
  } finally {
    global.fetch = originalFetch;
  }
});

test('accepte les actions partagées avant le premier import Excel', () => {
  const current = {version: 2, sheets: null, additions: [action]};
  assert.deepEqual(shared.validate(current), current);
});

test('fusionne les actions locales sans doublon et détecte les conflits', () => {
  const next = {...action, id: 'action-2'};
  assert.deepEqual(shared.mergeAdditions([action], [action, next]), {additions: [action, next], added: 1});
  assert.deepEqual(shared.mergeAdditions([action], [action]), {additions: [action], added: 0});
  assert.throws(() => shared.mergeAdditions([action], [{...action, task: 'Autre action'}]), /même identifiant/);
  assert.throws(() => shared.mergeAdditions([], [{...action, date: '2027-02-30'}]), /invalide/);
});

test('un nouvel import Excel conserve les actions déjà partagées', () => {
  const current = {version: 2, sheets: null, additions: [action]};
  assert.deepEqual(shared.replaceSheets(current, data), {
    version: 2, sheets: data.sheets, additions: [action]
  });
  assert.throws(() => shared.replaceSheets(current, {version: 2, sheets: null, additions: []}), /aucune feuille/);
});

test('refuse les identifiants partagés en double et les anciens formats incomplets', () => {
  assert.throws(() => shared.validate({version: 2, sheets: null, additions: [action, action]}), /double/);
  assert.throws(() => shared.validate({version: 1, sheets: null}), /invalide/);
});

test('signale les conflits et refuse les données invalides', async () => {
  const originalFetch = global.fetch;
  try {
    global.fetch = async () => ({status: 409, ok: false});
    await assert.rejects(shared.write('jeton-test', data, 'revision'), /changé/);
    assert.throws(() => shared.validate({version: 1, sheets: []}), /invalide/);
    assert.throws(() => shared.validate({version: 1, sheets: [{
      ...data.sheets[0], entries: [{...data.sheets[0].entries[0], date: '2027-02-30'}]
    }]}), /invalide/);
  } finally {
    global.fetch = originalFetch;
  }
});

test('signale les erreurs GitHub au lieu de les traiter comme un historique vide', async () => {
  const originalFetch = global.fetch;
  try {
    global.fetch = async () => ({status: 403, ok: false});
    await assert.rejects(shared.read(), /403/);
    await assert.rejects(shared.write('jeton-test', data, null), /403/);
    await assert.rejects(shared.write('', data, null), /jeton GitHub/);
  } finally {
    global.fetch = originalFetch;
  }
});

test('signale les erreurs réseau et utilise un signal de délai', async () => {
  const originalFetch = global.fetch;
  try {
    global.fetch = async (url, options) => {
      assert.ok(options.signal instanceof AbortSignal);
      throw new TypeError('NetworkError');
    };
    await assert.rejects(shared.read(), /Connexion à GitHub impossible/);
  } finally {
    global.fetch = originalFetch;
  }
});
