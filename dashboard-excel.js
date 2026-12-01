(function (root) {
  const dashboard = typeof module !== 'undefined' && module.exports ? require('./dashboard.js') : root.AppointmentDashboard;
  const teams = { rental: 'Arrendamientos', sales: 'Ventas' };
  const metricKeys = ['total', 'completed', 'rented', 'cancelled', 'unresolved'];
  const metricHeaders = ['Total', 'Realizadas', 'Arrendadas', 'Canceladas', 'Sin resultado'];
  const mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const spreadsheetNS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const relationshipsNS = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const documentRelationshipsNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

  function buildReport(data, { date, mode, team = 'all', advisor = 'all', generatedAt = new Date() }) {
    const clean = dashboard.normalize(data);
    if (!['week', 'month'].includes(mode) || !['all', 'rental', 'sales'].includes(team)
      || !date || !Number.isFinite(date.getTime()) || !Number.isFinite(generatedAt.getTime())) {
      throw new Error('EXCEL_FILTERS');
    }
    const rows = dashboard.filterRows(clean.advisors, team, advisor)
      .sort((a, b) => a.team.localeCompare(b.team) || a.advisor_name.localeCompare(b.advisor_name, 'es'));
    if (advisor !== 'all' && !rows.length) throw new Error('EXCEL_FILTERS');
    const { start, end } = dashboard.period(date, mode);
    const last = new Date(`${end}T12:00:00`);
    last.setDate(last.getDate() - 1);
    const finish = `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, '0')}-${String(last.getDate()).padStart(2, '0')}`;
    const counts = row => metricKeys.map(key => row[key]);
    const total = dashboard.totals(rows);
    const context = [
      ['Dashboard de citas · Félix Trujillo Falla'],
      ['Periodo', mode === 'month' ? 'Mes' : 'Semana', 'Desde', start, 'Hasta', finish],
      ['Equipo', teams[team] || 'Todos', 'Asesor', advisor === 'all' ? 'Todos' : rows[0].advisor_name],
      ['Generado (UTC)', generatedAt.toISOString()],
      [],
    ];
    function sheet(name, headers, body, footer, widths) {
      return { name, rows: [...context.map(row => [...row]), headers, ...body, footer],
        headerRow: 6, totalRow: 7 + body.length, widths };
    }
    const summary = sheet('Resumen', ['Equipo', ...metricHeaders],
      Object.keys(teams).filter(key => team === 'all' || team === key)
        .map(key => [teams[key], ...counts(dashboard.totals(dashboard.filterRows(rows, key)))]),
      ['Total seleccionado', ...counts(total)], [30, 18, 18, 18, 18, 18]);
    summary.rows.push([],
      ['Cada cita cuenta en un solo resultado. El total también incluye las citas sin resultado.'],
      ['Arrendadas cuenta citas con ese resultado, no inmuebles distintos ni contratos.'],
      ['Se usa la fecha de la cita y el asesor asignado. Las citas eliminadas no se incluyen.'],
      ['Otros se incluye en el total; las reservas nuevas cuentan como sin resultado.']);
    const advisors = sheet('Por asesor', ['Asesor', 'Equipo', 'Estado del asesor', ...metricHeaders],
      rows.map(row => [row.advisor_name, teams[row.team], row.active ? 'Activo' : 'Inactivo', ...counts(row)]),
      ['Total seleccionado', '', '', ...counts(total)], [36, 22, 20, 18, 18, 18, 18, 18]);
    const categories = (key, name, label) => sheet(name, [label, ...metricHeaders],
      dashboard.groupCategories(clean[key], team, advisor).map(row => [row.label, ...counts(row)]),
      ['Total seleccionado', ...counts(total)], [48, 18, 18, 18, 18, 18]);
    return { filename: `dashboard-citas_${mode === 'month' ? 'mes' : 'semana'}_${start}_${finish}.xlsx`,
      sheets: [summary, advisors, categories('subjects', 'Por asunto', 'Asunto'), categories('sources', 'Por Captado', 'Captado')] };
  }

  function xml(value) {
    // Inline strings never become formulas, hyperlinks or external workbook references.
    return String(value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uD800-\uDFFF\uFFFE\uFFFF]/gu, '')
      .replace(/_x([0-9a-f]{4})_/gi, '_x005F_x$1_')
      .replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character]);
  }
  function columnName(index) {
    let name = '';
    for (let n = index + 1; n; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + (n - 1) % 26) + name;
    return name;
  }
  function worksheet(sheet) {
    if (sheet.rows.length > 1048576) throw new Error('EXCEL_LIMIT');
    if (sheet.rows.length > 1048576) throw new Error('EXCEL_LIMIT');
    const columns = sheet.widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join('');
    const rows = sheet.rows.map((row, rowIndex) => {
      const number = rowIndex + 1;
      const cells = row.map((value, index) => {
        if (value === '' || value === null || value === undefined) return '';
        const numeric = typeof value === 'number';
        if (numeric ? !Number.isSafeInteger(value) : String(value).length > 32767) throw new Error('EXCEL_LIMIT');
        const style = number === sheet.headerRow ? 1 : number === 1 ? 2 : number === sheet.totalRow ? 3 : numeric ? 4 : 0;
        const address = `${columnName(index)}${number}`;
        return numeric ? `<c r="${address}" s="${style}"><v>${value}</v></c>`
          : `<c r="${address}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
      }).join('');
      return `<row r="${number}">${cells}</row>`;
    }).join('');
    const lastColumn = columnName(sheet.widths.length - 1);
    const merges = [`A1:${lastColumn}1`, `D3:${lastColumn}3`, `B4:${lastColumn}4`];
    sheet.rows.forEach((row, index) => {
      if (index + 1 > sheet.totalRow && row.length === 1) merges.push(`A${index + 1}:${lastColumn}${index + 1}`);
    });
    return `${declaration}<worksheet xmlns="${spreadsheetNS}">
      <dimension ref="A1:${lastColumn}${sheet.rows.length}"/>
      <sheetViews><sheetView workbookViewId="0"><pane ySplit="${sheet.headerRow}" topLeftCell="A${sheet.headerRow + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
      <sheetFormatPr defaultRowHeight="22"/><cols>${columns}</cols><sheetData>${rows}</sheetData>
      <autoFilter ref="A${sheet.headerRow}:${lastColumn}${Math.max(sheet.headerRow, sheet.totalRow - 1)}"/>
      <mergeCells count="${merges.length}">${merges.map(ref => `<mergeCell ref="${ref}"/>`).join('')}</mergeCells>
      </worksheet>`;
  }

  const styles = `${declaration}<styleSheet xmlns="${spreadsheetNS}">
    <fonts count="3">
      <font><sz val="11"/><name val="Calibri"/><color rgb="FF1F2933"/></font>
      <font><b/><sz val="11"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font>
      <font><b/><sz val="12"/><name val="Calibri"/><color rgb="FF174E46"/></font>
    </fonts>
    <fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
      <fill><patternFill patternType="solid"><fgColor rgb="FF174E46"/><bgColor indexed="64"/></patternFill></fill>
      <fill><patternFill patternType="solid"><fgColor rgb="FFEDF5F2"/><bgColor indexed="64"/></patternFill></fill></fills>
    <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
    <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
    <cellXfs count="5">
      <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
      <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
      <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
      <xf numFmtId="3" fontId="2" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1"/>
      <xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
    </cellXfs>
    <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
  </styleSheet>`;

  // Small, uncompressed ZIP/OOXML writer. No CDN, macros, formulas or runtime dependencies.
  const crcTable = Array.from({ length: 256 }, (_, value) => {
    for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xEDB88320 ^ (value >>> 1) : value >>> 1;
    return value >>> 0;
  });
  function crc32(bytes) {
    let value = 0xFFFFFFFF;
    for (const byte of bytes) value = crcTable[(value ^ byte) & 255] ^ (value >>> 8);
    return (value ^ 0xFFFFFFFF) >>> 0;
  }
  function zip(files) {
    const encoder = new TextEncoder();
    const chunks = [];
    const directory = [];
    let offset = 0;
    for (const [path, text] of files) {
      const name = encoder.encode(path);
      const content = encoder.encode(text);
      const crc = crc32(content);
      const header = new Uint8Array(30 + name.length);
      const local = new DataView(header.buffer);
      local.setUint32(0, 0x04034B50, true);
      local.setUint16(4, 20, true);
      local.setUint16(6, 0x0800, true);
      local.setUint16(12, 33, true); // 1980-01-01, the first DOS ZIP date.
      local.setUint32(14, crc, true);
      local.setUint32(18, content.length, true);
      local.setUint32(22, content.length, true);
      local.setUint16(26, name.length, true);
      header.set(name, 30);
      const central = new Uint8Array(46 + name.length);
      const entry = new DataView(central.buffer);
      entry.setUint32(0, 0x02014B50, true);
      entry.setUint16(4, 20, true);
      entry.setUint16(6, 20, true);
      entry.setUint16(8, 0x0800, true);
      entry.setUint16(14, 33, true);
      entry.setUint32(16, crc, true);
      entry.setUint32(20, content.length, true);
      entry.setUint32(24, content.length, true);
      entry.setUint16(28, name.length, true);
      entry.setUint32(42, offset, true);
      central.set(name, 46);
      chunks.push(header, content);
      directory.push(central);
      offset += header.length + content.length;
    }
    const directoryLength = directory.reduce((sum, entry) => sum + entry.length, 0);
    const end = new Uint8Array(22);
    const view = new DataView(end.buffer);
    view.setUint32(0, 0x06054B50, true);
    view.setUint16(8, files.length, true);
    view.setUint16(10, files.length, true);
    view.setUint32(12, directoryLength, true);
    view.setUint32(16, offset, true);
    const bytes = new Uint8Array(offset + directoryLength + end.length);
    let position = 0;
    for (const chunk of [...chunks, ...directory, end]) { bytes.set(chunk, position); position += chunk.length; }
    return bytes;
  }

  function create(data, options) {
    const report = buildReport(data, options);
    const files = [
      ['[Content_Types].xml', `${declaration}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
        <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
        <Default Extension="xml" ContentType="application/xml"/>
        <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
        <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
        ${report.sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}
        </Types>`],
      ['_rels/.rels', `${declaration}<Relationships xmlns="${relationshipsNS}"><Relationship Id="rId1" Type="${documentRelationshipsNS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', `${declaration}<workbook xmlns="${spreadsheetNS}" xmlns:r="${documentRelationshipsNS}"><sheets>
        ${report.sheets.map((sheet, i) => `<sheet name="${xml(sheet.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}
        </sheets></workbook>`],
      ['xl/_rels/workbook.xml.rels', `${declaration}<Relationships xmlns="${relationshipsNS}">
        ${report.sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${documentRelationshipsNS}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}
        <Relationship Id="rId5" Type="${documentRelationshipsNS}/styles" Target="styles.xml"/>
        </Relationships>`],
      ['xl/styles.xml', styles],
      ...report.sheets.map((sheet, i) => [`xl/worksheets/sheet${i + 1}.xml`, worksheet(sheet)]),
    ];
    return { bytes: zip(files), filename: report.filename, mimeType };
  }

  const excel = { buildReport, create };
  if (typeof module !== 'undefined' && module.exports) module.exports = excel;
  else root.DashboardExcel = excel;
})(globalThis);
