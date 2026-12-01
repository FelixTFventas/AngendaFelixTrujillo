const { test } = require('node:test');
const assert = require('node:assert/strict');
const excel = require('../dashboard-excel.js');
const { readWorkbook } = require('./helpers/xlsx.cjs');

function payload() {
  const advisors = [
    { advisor_id: 'a', advisor_name: 'Ana', team: 'sales', active: true, total: 8, completed: 5, rented: 1, cancelled: 1, unresolved: 1 },
    { advisor_id: 'b', advisor_name: 'Luis', team: 'rental', active: true, total: 4, completed: 2, rented: 1, cancelled: 0, unresolved: 1 },
    { advisor_id: 'c', advisor_name: 'Inactivo', team: 'sales', active: false, total: 2, completed: 1, rented: 0, cancelled: 1, unresolved: 0 },
    { advisor_id: 'a', advisor_name: 'Ana', team: 'rental', active: true, total: 1, completed: 0, rented: 0, cancelled: 0, unresolved: 1 },
    { advisor_id: 'd', advisor_name: 'Sin citas', team: 'sales', active: true, total: 0, completed: 0, rented: 0, cancelled: 0, unresolved: 0 },
  ];
  return { protocol: 'outcomes-v1', advisors,
    subjects: advisors.filter(row => row.total).map(row => ({ ...row, label:
      row.advisor_id === 'c' ? 'Asunto histórico <Centro>' : row.advisor_id === 'a' && row.team === 'rental' ? 'Otros' : 'Visita comercial' })),
    sources: advisors.filter(row => row.total).map(row => ({ ...row, label:
      row.advisor_id === 'c' || (row.advisor_id === 'a' && row.team === 'rental') ? 'Sin registrar' : 'WhatsApp' })) };
}
const options = { date: new Date(2026, 10, 18), mode: 'week', generatedAt: new Date('2026-12-01T15:00:00Z') };

function assertMatchesModel(workbook, model) {
  for (let index = 0; index < model.sheets.length; index += 1) {
    const sheet = model.sheets[index];
    sheet.rows.forEach((row, rowIndex) => row.forEach((value, column) => {
      if (value === '') return;
      const address = `${String.fromCharCode(65 + column)}${rowIndex + 1}`;
      assert.equal(workbook.sheets[index].cells.get(address), value, `${sheet.name}: ${address}`);
    }));
  }
}

test('genera un XLSX real con cuatro hojas, relaciones válidas, estilos, filtros y encabezados fijos', () => {
  const report = excel.create(payload(), options);
  assert.ok(report.bytes instanceof Uint8Array);
  assert.equal(report.mimeType, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  assert.equal(report.filename, 'dashboard-citas_semana_2026-11-16_2026-11-22.xlsx');
  const workbook = readWorkbook(report.bytes);
  assert.equal(workbook.files.size, 9);
  assert.deepEqual(workbook.sheets.map(sheet => sheet.name), ['Resumen', 'Por asesor', 'Por asunto', 'Por Captado']);
  const relationships = workbook.documents.get('xl/_rels/workbook.xml.rels');
  assert.equal(relationships.querySelectorAll('Relationship').length, 5);
  for (const rel of relationships.querySelectorAll('Relationship')) {
    assert.ok(workbook.files.has(`xl/${rel.getAttribute('Target')}`));
    assert.equal(rel.hasAttribute('TargetMode'), false);
  }
  assert.ok(workbook.files.get('[Content_Types].xml').includes('spreadsheetml.sheet.main+xml'));
  for (const sheet of workbook.sheets) {
    assert.equal(sheet.xml.querySelector('pane').getAttribute('ySplit'), '6');
    assert.equal(sheet.xml.querySelector('autoFilter').getAttribute('ref').startsWith('A6:'), true);
    assert.ok(sheet.xml.querySelectorAll('mergeCell').length >= 3);
    assert.equal(sheet.cells.get('D2'), '2026-11-16');
    assert.equal(sheet.cells.get('F2'), '2026-11-22');
    assert.equal(sheet.cells.get('B4'), '2026-12-01T15:00:00.000Z');
  }
  assertMatchesModel(workbook, excel.buildReport(payload(), options));
});

test('exporta métricas numéricas independientes, historial, asesores con cero y Otros sin duplicar totales', () => {
  const data = payload();
  const before = JSON.stringify(data);
  const model = excel.buildReport(data, options);
  assert.equal(JSON.stringify(data), before);
  for (const sheet of model.sheets) {
    assert.deepEqual(sheet.rows[sheet.totalRow - 1].slice(-5), [15, 8, 2, 2, 3]);
    assert.deepEqual(sheet.rows[5].slice(-5), ['Total', 'Realizadas', 'Arrendadas', 'Canceladas', 'Sin resultado']);
  }
  assert.equal(model.sheets[1].rows.some(row => row[0] === 'Inactivo' && row[2] === 'Inactivo'), true);
  assert.equal(model.sheets[1].rows.some(row => row[0] === 'Sin citas' && row[3] === 0), true);
  assert.deepEqual(model.sheets[2].rows.find(row => row[0] === 'Otros'), ['Otros', 1, 0, 0, 0, 1]);
  assert.deepEqual(model.sheets[3].rows.find(row => row[0] === 'Sin registrar'), ['Sin registrar', 3, 1, 0, 1, 1]);
  assert.equal(model.sheets[1].rows.filter(row => row[0] === 'Ana').length, 2);
  const workbook = readWorkbook(excel.create(data, options).bytes);
  assertMatchesModel(workbook, model);
  for (const sheet of workbook.sheets) {
    for (const cell of sheet.xml.querySelectorAll('c:not([t])')) assert.ok(Number.isSafeInteger(Number(cell.querySelector('v').textContent)));
  }
});

test('los mismos filtros de equipo y asesor se aplican a las cuatro hojas y quedan registrados', () => {
  for (const [team, advisor, expected] of [
    ['sales', 'all', [10, 6, 1, 2, 1]], ['rental', 'all', [5, 2, 1, 0, 2]],
    ['all', 'a', [9, 5, 1, 1, 2]], ['sales', 'a', [8, 5, 1, 1, 1]], ['rental', 'a', [1, 0, 0, 0, 1]],
  ]) {
    const settings = { ...options, team, advisor };
    const model = excel.buildReport(payload(), settings);
    for (const sheet of model.sheets) {
      assert.deepEqual(sheet.rows[sheet.totalRow - 1].slice(-5), expected, `${team} / ${advisor} / ${sheet.name}`);
      assert.equal(sheet.rows[2][1], team === 'sales' ? 'Ventas' : team === 'rental' ? 'Arrendamientos' : 'Todos');
      assert.equal(sheet.rows[2][3], advisor === 'all' ? 'Todos' : 'Ana');
    }
    assertMatchesModel(readWorkbook(excel.create(payload(), settings).bytes), model);
  }
});

test('los periodos semanales y mensuales exportan el último día incluido, incluso en años bisiestos', () => {
  for (const [date, mode, filename, end] of [
    [new Date(2027, 0, 3), 'week', 'dashboard-citas_semana_2026-12-28_2027-01-03.xlsx', '2027-01-03'],
    [new Date(2028, 1, 15), 'month', 'dashboard-citas_mes_2028-02-01_2028-02-29.xlsx', '2028-02-29'],
    [new Date(2026, 11, 31), 'month', 'dashboard-citas_mes_2026-12-01_2026-12-31.xlsx', '2026-12-31'],
  ]) {
    const report = excel.create(payload(), { ...options, date, mode });
    assert.equal(report.filename, filename);
    assert.equal(readWorkbook(report.bytes).sheets[0].cells.get('F2'), end);
  }
});

test('periodos vacíos y asesores sin citas producen un archivo válido con totales cero', () => {
  const empty = { protocol: 'outcomes-v1', advisors: [], subjects: [], sources: [] };
  const report = excel.create(empty, options);
  assertMatchesModel(readWorkbook(report.bytes), excel.buildReport(empty, options));
  const zero = excel.buildReport(payload(), { ...options, advisor: 'd' });
  for (const sheet of zero.sheets) assert.deepEqual(sheet.rows[sheet.totalRow - 1].slice(-5), [0, 0, 0, 0, 0]);
  assert.equal(zero.sheets[2].totalRow, 7);
  assert.equal(readWorkbook(report.bytes).sheets[2].xml.querySelector('autoFilter').getAttribute('ref'), 'A6:F6');
});

test('no incorpora información privada ni interpreta los textos como fórmulas o enlaces', () => {
  const data = payload();
  const name = '=HYPERLINK("https://example.com","Ñ & <Centro>")';
  data.advisors[0].advisor_name = name;
  data.advisors[0].phone = 'TELEFONO-PRIVADO';
  data.advisors[0].client = 'CLIENTE-PRIVADO';
  data.subjects[0].notes = 'NOTAS-PRIVADAS';
  data.subjects[0].label = '+SUM(1,2) & <Centro> "áéíóú"';
  data.sources[0].label = '@SUM(1,2)';
  const workbook = readWorkbook(excel.create(data, options).bytes);
  assert.equal([...workbook.sheets[1].cells.values()].includes(name), true);
  assert.equal([...workbook.sheets[2].cells.values()].includes(data.subjects[0].label), true);
  assert.equal([...workbook.sheets[3].cells.values()].includes(data.sources[0].label), true);
  for (const [path, content] of workbook.files) {
    assert.doesNotMatch(content, /TELEFONO-PRIVADO|CLIENTE-PRIVADO|NOTAS-PRIVADAS/);
    assert.doesNotMatch(path, /vbaProject|externalLinks/);
  }
  for (const sheet of workbook.sheets) {
    assert.equal(sheet.xml.querySelector('f'), null);
    assert.equal(sheet.xml.querySelector('hyperlink'), null);
    const cell = Array.from(sheet.xml.querySelectorAll('c')).find(item => item.textContent === name);
    if (cell) assert.equal(cell.getAttribute('t'), 'inlineStr');
  }
});

test('conserva acentos, emojis y secuencias OOXML literales y elimina caracteres XML ilegales', () => {
  const data = payload();
  data.subjects[0].label = 'Reunión 🏠 _x0041_ \u0000 <Centro>';
  const workbook = readWorkbook(excel.create(data, options).bytes);
  assert.ok([...workbook.sheets[2].cells.values()].includes('Reunión 🏠 _x0041_  <Centro>'));
});

test('rechaza respuestas incompletas y filtros inválidos antes de generar un archivo engañoso', () => {
  const invalid = payload();
  invalid.sources = [];
  assert.throws(() => excel.create(invalid, options), /DASHBOARD_OUTCOMES_FORMAT/);
  for (const settings of [
    { team: 'otro' }, { advisor: 'desconocido' }, { mode: 'year' }, { date: new Date(NaN) }, { team: 'rental', advisor: 'c' },
  ]) assert.throws(() => excel.create(payload(), { ...options, ...settings }), /EXCEL_FILTERS/);
});

test('exporta todas las agrupaciones aunque haya más de mil, sin límite de filas de la interfaz', () => {
  const row = { advisor_id: 'a', team: 'sales', total: 1205, completed: 0, rented: 0, cancelled: 0, unresolved: 1205 };
  const data = { protocol: 'outcomes-v1', advisors: [{ ...row, advisor_name: 'Ana', active: true }],
    subjects: Array.from({ length: 1205 }, (_, index) => ({ ...row, label: `Asunto ${index}`, total: 1, unresolved: 1 })),
    sources: [{ ...row, label: 'Sin registrar' }] };
  const workbook = readWorkbook(excel.create(data, options).bytes);
  assert.equal(workbook.sheets[2].xml.querySelectorAll('row').length, 1212);
  assert.equal(workbook.sheets[2].cells.get('B1212'), 1205);
  assert.equal(workbook.sheets[2].cells.get('F1212'), 1205);
});

test('no trunca silenciosamente textos que excedan el tamaño de una celda de Excel', () => {
  const data = payload();
  data.advisors[0].advisor_name = 'a'.repeat(32768);
  assert.throws(() => excel.create(data, options), /EXCEL_LIMIT/);
});
