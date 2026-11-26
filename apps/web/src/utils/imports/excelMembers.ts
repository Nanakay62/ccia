import ExcelJS from 'exceljs';

export interface ParsedExcelMemberRow {
  title?: string;
  firstName?: string;
  lastName?: string;
  fullName: string;
  envelopeNumber?: string;
  memberNumber?: string;
  phone?: string;
  email?: string;
  familyGroup?: string;
  department?: string;
}

/**
 * Normalizes any ExcelJS cell value (string, number, Date, hyperlink, richText, formula result)
 * into a clean trimmed string.
 */
export function excelCellToString(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value).trim();
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if (Array.isArray(obj.richText)) {
      return obj.richText
        .map((part) => (part && typeof part === 'object' ? String((part as Record<string, unknown>).text ?? '') : ''))
        .join('')
        .trim();
    }
    if ('text' in obj && obj.text !== undefined) {
      return excelCellToString(obj.text);
    }
    if ('result' in obj && obj.result !== undefined) {
      return excelCellToString(obj.result);
    }
  }
  return String(value).trim();
}

function escapeCsvCell(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n') || value.includes('\r')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Reads the first worksheet of an Excel (.xlsx) workbook and returns CSV text
 * compatible with the domain dry-run/validation engine.
 */
export async function parseExcelWorkbookToCsv(buffer: ArrayBuffer): Promise<string> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) {
    throw new Error('The uploaded Excel workbook contains no worksheets.');
  }

  const lines: string[] = [];
  let maxCols = 0;

  sheet.eachRow({ includeEmpty: false }, (row) => {
    const cellCount = Math.max(row.cellCount, row.actualCellCount, maxCols);
    if (lines.length === 0) {
      maxCols = cellCount;
    }
    const cols = Math.max(maxCols, cellCount);
    const values: string[] = [];
    for (let c = 1; c <= cols; c++) {
      values.push(excelCellToString(row.getCell(c).value));
    }
    if (values.some((v) => v.length > 0)) {
      lines.push(values.map(escapeCsvCell).join(','));
    }
  });

  if (lines.length === 0) {
    throw new Error('The uploaded Excel sheet is empty.');
  }

  return lines.join('\n');
}

function normalizeHeader(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Parses an Excel (.xlsx) member roster into structured member rows.
 * Supports flexible column header names or default template order.
 */
export async function parseMembersExcelBuffer(buffer: ArrayBuffer): Promise<ParsedExcelMemberRow[]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) {
    throw new Error('The uploaded Excel workbook contains no worksheets.');
  }

  const headerMap = new Map<string, number>();
  const rows: ParsedExcelMemberRow[] = [];

  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    const colCount = Math.max(row.cellCount, row.actualCellCount);
    const rawValues: string[] = [];
    for (let c = 1; c <= colCount; c++) {
      rawValues.push(excelCellToString(row.getCell(c).value));
    }
    if (!rawValues.some((v) => v.length > 0)) return;

    if (rowNumber === 1 && headerMap.size === 0) {
      const normalized = rawValues.map(normalizeHeader);
      const looksLikeHeader = normalized.some((h) =>
        ['fullname', 'firstname', 'lastname', 'name', 'phone', 'email', 'title', 'department', 'familygroup', 'household', 'membernumber', 'envelopenumber'].includes(h)
      );
      if (looksLikeHeader) {
        normalized.forEach((h, idx) => {
          if (h) headerMap.set(h, idx);
        });
        return;
      }
    }

    const pick = (aliases: string[], fallbackIndex?: number): string => {
      for (const alias of aliases) {
        const idx = headerMap.get(alias);
        if (idx !== undefined && rawValues[idx]) return rawValues[idx]!;
      }
      if (headerMap.size === 0 && fallbackIndex !== undefined) {
        return rawValues[fallbackIndex] ?? '';
      }
      return '';
    };

    const title = pick(['title'], 0) || undefined;
    const firstName = pick(['firstname', 'givenname', 'first'], 1) || undefined;
    const lastName = pick(['lastname', 'surname', 'last'], 2) || undefined;
    const explicitFullName = pick(['fullname', 'membername', 'name']);
    const fullName = (explicitFullName || `${firstName || ''} ${lastName || ''}`.trim()).trim();

    if (!fullName) return;

    rows.push({
      title,
      firstName: firstName || fullName.split(/\s+/)[0],
      lastName: lastName || fullName.split(/\s+/).slice(1).join(' ') || undefined,
      fullName,
      phone: pick(['phone', 'phonenumber', 'mobile', 'telephone'], 3) || undefined,
      email: pick(['email', 'emailaddress'], 4) || undefined,
      familyGroup: pick(['familygroup', 'householdname', 'household', 'family'], 5) || undefined,
      department: pick(['department', 'ministry', 'fellowship'], 6) || undefined,
      envelopeNumber: pick(['envelopenumber', 'envelope', 'envno']) || undefined,
      memberNumber: pick(['membernumber', 'memberno', 'memno']) || undefined,
    });
  });

  return rows;
}

export interface ExcelTemplateSpec {
  filename: string;
  sheetName?: string;
  headers: string[];
  sampleRows: string[][];
}

export async function buildExcelTemplateBuffer(spec: ExcelTemplateSpec): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Church Accounting System';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(spec.sheetName || 'Members', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  const headerRow = sheet.addRow(spec.headers);
  headerRow.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1E3A8A' },
  };
  headerRow.height = 24;
  headerRow.alignment = { vertical: 'middle' };

  for (const rowValues of spec.sampleRows) {
    const row = sheet.addRow(rowValues);
    row.font = { name: 'Calibri', size: 10 };
  }

  spec.headers.forEach((h, idx) => {
    const col = sheet.getColumn(idx + 1);
    const maxSample = spec.sampleRows.reduce((m, r) => Math.max(m, (r[idx] || '').length), 0);
    col.width = Math.min(Math.max(h.length, maxSample, 14) + 4, 38);
  });

  const rawBuffer = await workbook.xlsx.writeBuffer();
  return rawBuffer instanceof Uint8Array ? rawBuffer : new Uint8Array(rawBuffer);
}

export async function downloadExcelTemplate(spec: ExcelTemplateSpec): Promise<void> {
  const bytes = await buildExcelTemplateBuffer(spec);
  const blob = new Blob([bytes as BlobPart], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = spec.filename.endsWith('.xlsx') ? spec.filename : `${spec.filename}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
