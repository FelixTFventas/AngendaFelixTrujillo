const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');

// Read the ZIP directory independently from the writer; verify every local entry and CRC.
function unzip(bytes) {
  const buffer = Buffer.from(bytes);
  const end = buffer.length - 22;
  assert.equal(buffer.readUInt32LE(end), 0x06054B50);
  const count = buffer.readUInt16LE(end + 10);
  let offset = buffer.readUInt32LE(end + 16);
  const files = new Map();
  for (let index = 0; index < count; index += 1) {
    assert.equal(buffer.readUInt32LE(offset), 0x02014B50);
    assert.equal(buffer.readUInt16LE(offset + 10), 0, 'ZIP sin compresión');
    const nameLength = buffer.readUInt16LE(offset + 28);
    const size = buffer.readUInt32LE(offset + 24);
    const start = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLength);
    assert.equal(buffer.readUInt32LE(start), 0x04034B50);
    assert.equal(buffer.readUInt32LE(start + 22), size);
    assert.equal(buffer.readUInt16LE(start + 26), nameLength);
    const content = buffer.subarray(start + 30 + nameLength, start + 30 + nameLength + size);
    let crc = -1;
    for (const byte of content) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ ((crc & 1) ? 0xEDB88320 : 0);
    }
    assert.equal((crc ^ -1) >>> 0, buffer.readUInt32LE(offset + 16), name);
    assert.equal(buffer.readUInt32LE(start + 14), buffer.readUInt32LE(offset + 16));
    assert.equal(files.has(name), false);
    files.set(name, content.toString('utf8'));
    offset += 46 + nameLength + buffer.readUInt16LE(offset + 30) + buffer.readUInt16LE(offset + 32);
  }
  assert.equal(offset, end);
  return files;
}

function readWorkbook(bytes) {
  const files = unzip(bytes);
  const dom = new JSDOM('');
  const parser = new dom.window.DOMParser();
  const documents = new Map([...files].map(([name, content]) => {
    const xml = parser.parseFromString(content, 'application/xml');
    assert.equal(xml.querySelector('parsererror'), null, name);
    return [name, xml];
  }));
  const sheets = Array.from(documents.get('xl/workbook.xml').querySelectorAll('sheet')).map((sheet, index) => {
    const xml = documents.get(`xl/worksheets/sheet${index + 1}.xml`);
    const cells = new Map(Array.from(xml.querySelectorAll('c')).map(cell => [
      cell.getAttribute('r'), cell.getAttribute('t') === 'inlineStr'
        ? cell.querySelector('t').textContent.replace(/_x([0-9a-f]{4})_/gi, (_, code) => String.fromCharCode(parseInt(code, 16)))
        : Number(cell.querySelector('v').textContent),
    ]));
    const rows = Array.from(xml.querySelectorAll('row')).map(row => Array.from(row.querySelectorAll('c')).map(cell => cells.get(cell.getAttribute('r'))));
    return { name: sheet.getAttribute('name'), xml, cells, rows };
  });
  dom.window.close();
  return { files, documents, sheets };
}

module.exports = { unzip, readWorkbook };
