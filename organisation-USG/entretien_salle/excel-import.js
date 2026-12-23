(function (root) {
  const monthNumbers = {
    janvier: '01', fevrier: '02', mars: '03', avril: '04', mai: '05', juin: '06',
    juillet: '07', aout: '08', septembre: '09', octobre: '10', novembre: '11', decembre: '12'
  };
  const weekdays = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  const normalize = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

  function cellValue(cell) {
    if (cell.master !== cell) return null;
    let value = cell.value;
    if (value && typeof value === 'object' && !(value instanceof Date)) {
      if ('formula' in value || 'sharedFormula' in value) {
        if (value.result === undefined || value.result === null) {
          throw new Error(`La formule ${cell.address} de la feuille « ${cell.worksheet.name} » n’a pas de résultat enregistré. Ouvrez et enregistrez le fichier dans Excel.`);
        }
        value = value.result;
      } else if (Array.isArray(value.richText)) {
        value = value.richText.map(part => part.text).join('');
      } else if (typeof value.text === 'string') {
        value = value.text;
      } else {
        throw new Error(`La cellule ${cell.address} de la feuille « ${cell.worksheet.name} » contient une valeur non prise en charge.`);
      }
    }
    return value;
  }

  function cellText(cell) {
    const value = cellValue(cell);
    if (value === null || value === undefined) return '';
    if (typeof value !== 'string' && typeof value !== 'number') {
      throw new Error(`La cellule ${cell.address} de la feuille « ${cell.worksheet.name} » devrait contenir du texte.`);
    }
    return String(value).trim();
  }

  function cellDate(cell, date1904) {
    let value = cellValue(cell);
    if (value === null || value === undefined || value === '') return '';
    if (typeof value === 'string') {
      const text = value.trim();
      if (!text || monthNumbers[normalize(text)] || /^20\d{2}$/.test(text)) return '';
      const match = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
      if (match) {
        const iso = `${match[3]}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`;
        const date = new Date(iso + 'T00:00:00Z');
        if (!Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === iso) return iso;
      }
      throw new Error(`La date ${cell.address} de la feuille « ${cell.worksheet.name} » n’est pas reconnue.`);
    }
    if (typeof value === 'number' && value >= 30000 && value < 100000) {
      value = new Date(Date.UTC(1899, 11, 30) + (value + (date1904 ? 1462 : 0)) * 86400000);
    }
    if (typeof value === 'number' && value >= 2000 && value <= 2099) return '';
    if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
      throw new Error(`La date ${cell.address} de la feuille « ${cell.worksheet.name} » n’est pas reconnue.`);
    }
    return value.toISOString().slice(0, 10);
  }

  function extractWorkbook(workbook) {
    if (workbook.worksheets.length > 120) throw new Error('Le classeur contient trop de feuilles.');
    const sheets = [];
    for (const worksheet of workbook.worksheets) {
      const match = normalize(worksheet.name).match(/^([a-z]+)\s+(20\d{2})$/);
      const month = match && monthNumbers[match[1]];
      if (worksheet.rowCount > 10000) throw new Error(`La feuille « ${worksheet.name} » contient trop de lignes.`);
      const entries = [];
      let dayRows = 0;
      worksheet.eachRow(row => {
        const day = cellText(row.getCell(2));
        if (!weekdays.includes(normalize(day))) {
          if (month) {
            const values = [3, 4, 5, 6].map(column => cellText(row.getCell(column)));
            const title = normalize(values[0]);
            const header = title.startsWith('elements nettoyes') ||
              (title === 'matin' && normalize(values[1]).startsWith('qui') &&
                normalize(values[2]).replace(/\s/g, '') === 'apres-midi' && normalize(values[3]).startsWith('qui'));
            if (values.some(Boolean) && !header) {
              throw new Error(`Le jour de la ligne ${row.number} de la feuille « ${worksheet.name} » n’est pas reconnu.`);
            }
          }
          return;
        }
        dayRows++;
        if (!month) throw new Error(`La feuille « ${worksheet.name} » contient des actions mais son nom ne correspond pas à un mois et une année.`);
        for (const [shift, taskColumn, personColumn] of [['Matin', 3, 4], ['Après-midi', 5, 6]]) {
          const task = cellText(row.getCell(taskColumn));
          const person = cellText(row.getCell(personColumn));
          if (!task && !person) continue;
          entries.push({
            date: cellDate(row.getCell(1), !!workbook.properties.date1904),
            day, shift, task, person
          });
        }
      });
      if (!month) continue;
      if (!dayRows) throw new Error(`La feuille « ${worksheet.name} » ne contient pas les jours attendus en colonne B.`);
      sheets.push({name: worksheet.name, month: `${match[2]}-${month}`, entries});
    }
    if (!sheets.length || !sheets.some(sheet => sheet.entries.length)) {
      throw new Error('Aucune action trouvée dans des feuilles mensuelles au format attendu.');
    }
    if (new Set(sheets.map(sheet => sheet.month)).size !== sheets.length) {
      throw new Error('Plusieurs feuilles correspondent au même mois.');
    }
    return {version: 1, sheets};
  }

  const api = {extractWorkbook};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.EntretienExcel = api;
})(globalThis);
