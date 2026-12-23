const test = require('node:test');
const assert = require('node:assert/strict');
const ExcelJS = require('exceljs');
const {extractWorkbook} = require('./excel-import');

function workbook() {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('Janvier 2027', {state: 'hidden'});
  sheet.getRow(1).values = [new Date('2027-01-04T00:00:00Z'), 'Lundi', 'Nettoyage', 'Coach', 'Contrôle', ''];
  sheet.getRow(2).values = ['', 'Mardi', '', 'Coach'];
  return book;
}

test('extrait les deux créneaux, feuilles masquées et champs incomplets', async () => {
  const original = workbook();
  const copy = new ExcelJS.Workbook();
  await copy.xlsx.load(await original.xlsx.writeBuffer());
  const result = extractWorkbook(copy);
  assert.equal(result.sheets.length, 1);
  assert.equal(result.sheets[0].month, '2027-01');
  assert.deepEqual(result.sheets[0].entries, [
    {date: '2027-01-04', day: 'Lundi', shift: 'Matin', task: 'Nettoyage', person: 'Coach'},
    {date: '2027-01-04', day: 'Lundi', shift: 'Après-midi', task: 'Contrôle', person: ''},
    {date: '', day: 'Mardi', shift: 'Matin', task: '', person: 'Coach'}
  ]);
});

test('refuse une feuille de données dont le nom ne correspond pas à un mois', () => {
  const book = workbook();
  book.worksheets[0].name = 'Données';
  assert.throws(() => extractWorkbook(book), /nom ne correspond pas/);
});

test('refuse un classeur sans action et des mois dupliqués', () => {
  const empty = new ExcelJS.Workbook();
  empty.addWorksheet('Février 2027').getCell('B1').value = 'Lundi';
  assert.throws(() => extractWorkbook(empty), /Aucune action/);
  const duplicate = workbook();
  duplicate.addWorksheet('janvier  2027').getRow(1).values = [null, 'Lundi', 'Action'];
  assert.throws(() => extractWorkbook(duplicate), /même mois/);
});

test('refuse une formule sans résultat enregistré', () => {
  const book = workbook();
  book.worksheets[0].getCell('C1').value = {formula: '"Nettoyage"'};
  assert.throws(() => extractWorkbook(book), /résultat enregistré/);
});

test('accepte les dates textuelles valides et refuse les autres dates', () => {
  const book = workbook();
  book.worksheets[0].getCell('A1').value = '04/01/2027';
  assert.equal(extractWorkbook(book).sheets[0].entries[0].date, '2027-01-04');
  book.worksheets[0].getCell('A1').value = '31/02/2027';
  assert.throws(() => extractWorkbook(book), /date.*pas reconnue/);
});

test('refuse une action sur une ligne dont le jour est absent ou invalide', () => {
  const book = workbook();
  book.worksheets[0].getCell('B1').value = 'Lun';
  assert.throws(() => extractWorkbook(book), /jour.*pas reconnu/);
});
