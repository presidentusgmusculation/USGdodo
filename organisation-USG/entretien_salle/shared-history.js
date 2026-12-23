(function (root) {
  const url = 'https://api.github.com/repos/presidentusgmusculation/USGdodo/contents/organisation-USG/entretien_salle/historique-partage.json';
  const weekdays = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];

  function validAddition(entry) {
    if (!entry || typeof entry.id !== 'string' || !entry.id.trim() || entry.id.length > 200 ||
        typeof entry.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(entry.date) ||
        !['Matin', 'Après-midi'].includes(entry.shift) ||
        typeof entry.person !== 'string' || !entry.person.trim() || entry.person.length > 1000 ||
        typeof entry.task !== 'string' || !entry.task.trim() || entry.task.length > 20000) return false;
    const date = new Date(entry.date + 'T00:00:00Z');
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === entry.date;
  }

  function sameAddition(a, b) {
    return ['id', 'date', 'shift', 'person', 'task'].every(key => a[key] === b[key]);
  }

  function mergeAdditions(existing, incoming) {
    const result = [...existing];
    const byId = new Map(result.map(entry => [entry.id, entry]));
    let added = 0;
    for (const entry of incoming) {
      if (!validAddition(entry)) throw new Error('Une action à partager est invalide ou trop longue.');
      const previous = byId.get(entry.id);
      if (previous && !sameAddition(previous, entry)) {
        throw new Error('Une action partagée porte le même identifiant mais contient des données différentes.');
      }
      if (!previous) {
        result.push(entry);
        byId.set(entry.id, entry);
        added++;
      }
    }
    return {additions: result, added};
  }

  function validate(data) {
    if (!data || ![1, 2].includes(data.version) ||
        (data.version === 1 && !Array.isArray(data.sheets)) ||
        (data.version === 2 && data.sheets !== null && !Array.isArray(data.sheets)) ||
        (Array.isArray(data.sheets) && (!data.sheets.length || data.sheets.length > 120))) {
      throw new Error('Le format de l’historique partagé est invalide.');
    }
    const additions = data.version === 1 ? [] : data.additions;
    if (!Array.isArray(additions) || additions.length > 50000 ||
        !additions.every(validAddition) || new Set(additions.map(entry => entry.id)).size !== additions.length) {
      throw new Error('Les actions partagées sont invalides ou contiennent des identifiants en double.');
    }
    const months = new Set();
    let count = 0;
    for (const sheet of data.sheets || []) {
      if (!sheet || typeof sheet.name !== 'string' || !sheet.name.trim() || sheet.name.length > 100 ||
          typeof sheet.month !== 'string' || !/^20\d{2}-(0[1-9]|1[0-2])$/.test(sheet.month) ||
          months.has(sheet.month) || !Array.isArray(sheet.entries)) {
        throw new Error('Une feuille de l’historique partagé est invalide.');
      }
      months.add(sheet.month);
      count += sheet.entries.length;
      if (count + additions.length > 50000) throw new Error('L’historique partagé contient trop de saisies.');
      for (const entry of sheet.entries) {
        if (!entry || typeof entry.date !== 'string' ||
            (entry.date && (!/^\d{4}-\d{2}-\d{2}$/.test(entry.date) ||
              Number.isNaN(Date.parse(entry.date)) || new Date(entry.date).toISOString().slice(0, 10) !== entry.date)) ||
            typeof entry.day !== 'string' || !weekdays.includes(entry.day.toLowerCase().trim()) ||
            !['Matin', 'Après-midi'].includes(entry.shift) ||
            typeof entry.task !== 'string' || entry.task.length > 20000 ||
            typeof entry.person !== 'string' || entry.person.length > 1000 ||
            (!entry.task.trim() && !entry.person.trim())) {
          throw new Error('Une saisie de l’historique partagé est invalide.');
        }
      }
    }
    if (data.sheets && !count) throw new Error('L’historique partagé ne contient aucune saisie.');
    return {version: 2, sheets: data.sheets, additions};
  }

  function replaceSheets(current, imported) {
    const existing = validate(current);
    const workbook = validate(imported);
    if (!workbook.sheets) throw new Error('Le classeur importé ne contient aucune feuille.');
    return validate({version: 2, sheets: workbook.sheets, additions: existing.additions});
  }

  function headers(token) {
    return {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(token ? {Authorization: `Bearer ${token}`} : {})
    };
  }

  function decode(value) {
    const binary = atob(value.replace(/\s/g, ''));
    return new TextDecoder('utf-8', {fatal: true}).decode(Uint8Array.from(binary, char => char.charCodeAt(0)));
  }

  function encode(value) {
    const bytes = new TextEncoder().encode(value);
    if (bytes.length > 800000) throw new Error('L’historique dépasse la taille maximale autorisée de 800 Ko.');
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 8192) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
    }
    return btoa(binary);
  }

  async function request(options) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(url, {...options, signal: controller.signal});
      const body = response.ok ? await response.json() : null;
      return {response, body};
    } catch (error) {
      if (error.name === 'AbortError' || error.name === 'TypeError') {
        throw new Error('Connexion à GitHub impossible ou délai dépassé.');
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function read(token = '') {
    const {response, body: file} = await request({headers: headers(token), cache: 'no-store'});
    if (response.status === 404) return {sha: null, data: null};
    if (!response.ok) throw new Error(`Impossible de charger l’historique GitHub (${response.status}).`);
    if (!file || typeof file.sha !== 'string' || !file.sha || typeof file.content !== 'string' || !file.content) {
      throw new Error('Le fichier d’historique reçu de GitHub est invalide ou trop volumineux.');
    }
    return {sha: file.sha, data: validate(JSON.parse(decode(file.content)))};
  }

  async function write(token, data, sha) {
    if (!token) throw new Error('Renseignez un jeton GitHub autorisé à modifier le dépôt.');
    const content = encode(JSON.stringify(validate(data), null, 2) + '\n');
    const {response, body: result} = await request({
      method: 'PUT',
      headers: {...headers(token), 'Content-Type': 'application/json'},
      body: JSON.stringify({
        message: 'Actualiser l’historique d’entretien',
        content,
        ...(sha ? {sha} : {})
      })
    });
    if (response.status === 409 || response.status === 422) {
      throw new Error('L’historique a changé ou n’a pas pu être enregistré. Actualisez-le avant de réessayer.');
    }
    if (!response.ok) throw new Error(`Impossible d’enregistrer l’historique sur GitHub (${response.status}).`);
    if (!result || !result.content || typeof result.content.sha !== 'string' || !result.content.sha) {
      throw new Error('GitHub n’a pas confirmé la version enregistrée. Actualisez l’historique avant de continuer.');
    }
    return result.content.sha;
  }

  const api = {validate, read, write, mergeAdditions, sameAddition, replaceSheets};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.EntretienPartage = api;
})(globalThis);
