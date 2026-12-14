// Minimal dependency-free CSV helpers shared by the import flows.
//
// The parser handles the shapes produced by spreadsheet exports:
// a leading BOM, quoted cells (including embedded commas, quotes and
// newlines), CRLF line endings, and a trailing newline-less final row.

export function parseCsvLines(csvText: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentValue = '';
  let insideQuotes = false;

  const text = csvText.replace(/^\uFEFF/, '');

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    const nextCharacter = text[index + 1];

    if (character === '"') {
      if (insideQuotes && nextCharacter === '"') {
        currentValue += '"';
        index += 1;
      } else {
        insideQuotes = !insideQuotes;
      }

      continue;
    }

    if (character === ',' && !insideQuotes) {
      currentRow.push(currentValue);
      currentValue = '';
      continue;
    }

    if (
      (character === '\n' || character === '\r') &&
      !insideQuotes
    ) {
      if (
        character === '\r' &&
        nextCharacter === '\n'
      ) {
        index += 1;
      }

      currentRow.push(currentValue);
      currentValue = '';

      rows.push(currentRow);
      currentRow = [];

      continue;
    }

    currentValue += character;
  }

  if (
    currentValue.length > 0 ||
    currentRow.length > 0
  ) {
    currentRow.push(currentValue);
    rows.push(currentRow);
  }

  return rows;
}

export function escapeCsvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }

  return value;
}

export function buildCsv(
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>,
): string {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) =>
      row
        .map((cell) => escapeCsvCell(cell == null ? '' : String(cell)))
        .join(','),
    ),
  ];

  return `${lines.join('\r\n')}\r\n`;
}

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType = 'text/csv;charset=utf-8',
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);

  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    URL.revokeObjectURL(url);
  }
}
