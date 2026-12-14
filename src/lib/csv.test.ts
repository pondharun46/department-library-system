import { describe, expect, it } from 'vitest';

import { buildCsv, escapeCsvCell, parseCsvLines } from '@/lib/csv';

describe('parseCsvLines', () => {
  it('parses simple rows', () => {
    expect(parseCsvLines('a,b,c\n1,2,3')).toEqual([
      ['a', 'b', 'c'],
      ['1', '2', '3'],
    ]);
  });

  it('parses a final row without a trailing newline', () => {
    expect(parseCsvLines('a,b\n1,2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('strips a leading BOM', () => {
    expect(parseCsvLines('\uFEFFa,b')).toEqual([['a', 'b']]);
  });

  it('handles CRLF line endings without a trailing empty row', () => {
    expect(parseCsvLines('a,b\r\n1,2\r\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('keeps commas inside quoted cells', () => {
    expect(parseCsvLines('"hello, world",x')).toEqual([
      ['hello, world', 'x'],
    ]);
  });

  it('unescapes doubled quotes inside quoted cells', () => {
    expect(parseCsvLines('"say ""hi""",y')).toEqual([['say "hi"', 'y']]);
  });

  it('keeps newlines inside quoted cells', () => {
    expect(parseCsvLines('"line1\nline2",z')).toEqual([
      ['line1\nline2', 'z'],
    ]);
  });

  it('returns an empty array for empty input', () => {
    expect(parseCsvLines('')).toEqual([]);
  });
});

describe('escapeCsvCell', () => {
  it('leaves plain values untouched', () => {
    expect(escapeCsvCell('abc')).toBe('abc');
  });

  it('quotes values containing commas', () => {
    expect(escapeCsvCell('a,b')).toBe('"a,b"');
  });

  it('doubles embedded quotes', () => {
    expect(escapeCsvCell('say "hi"')).toBe('"say ""hi"""');
  });

  it('quotes values containing newlines', () => {
    expect(escapeCsvCell('a\nb')).toBe('"a\nb"');
  });
});

describe('buildCsv', () => {
  it('builds CRLF output with a trailing CRLF', () => {
    expect(buildCsv(['Name', 'Qty'], [['Widget', 3]])).toBe(
      'Name,Qty\r\nWidget,3\r\n',
    );
  });

  it('renders null and undefined cells as empty', () => {
    expect(
      buildCsv(['A', 'B'], [
        [null, undefined],
        ['x', 0],
      ]),
    ).toBe('A,B\r\n,\r\nx,0\r\n');
  });

  it('escapes cells that need quoting', () => {
    expect(buildCsv(['Note'], [['a,b']])).toBe('Note\r\n"a,b"\r\n');
  });
});
