/** Values accepted in programmatically supplied rows. CSV parsing returns strings. */
export type Scalar = string | number | bigint | boolean;
export type Row = Readonly<Record<string, Scalar | null | undefined>>;
export interface ParsedCSV {
  headers: string[];
  rows: Record<string, string>[];
  delimiter: ',' | '\t';
}
export type MappedRow = Record<string, Scalar | null | undefined> & { _row: number };
export interface Field {
  key: string;
  type: 'text' | 'decimal' | 'date';
  label?: string;
  required?: boolean;
}
export interface CompareConfig {
  scope: 'targets' | 'ledger';
  keyFields: readonly string[];
  fields: readonly Field[];
  protectedFields?: readonly string[];
  trimText?: boolean;
  scopeConfirmed?: boolean;
  timeConfirmed?: boolean;
}
export interface CompareInput {
  expected: readonly Row[];
  actual: readonly Row[];
  before?: readonly Row[] | null;
  config: CompareConfig;
}
export type Status = 'MATCH' | 'MISMATCH' | 'INVALID' | 'INSUFFICIENT';
export type IssueKind = 'missing' | 'mismatch' | 'protected-change' | 'deleted-row' | 'unexpected-change' | 'unexpected-row';
export interface Issue {
  id: string;
  kind: IssueKind;
  key: string[];
  column: string;
  label: string;
  expected: string;
  actual: string;
  before: string;
  row: number | null;
}
export interface CompareResult {
  status: Status;
  issues: Issue[];
  /** Human-readable Japanese messages; consumers should not parse these as codes. */
  errors: string[];
  stats: {
    expectedCount: number;
    actualCount: number;
    beforeCount: number;
    checkedCount: number;
    issueCount: number;
  };
  scope: string;
}
/** Throws on invalid CSV. Does not perform character-set decoding. */
export function parseCSV(text: string): ParsedCSV;
/** Maps internal field names to source CSV headers and adds a logical _row number. */
export function mapRows(parsed: ParsedCSV, mapping: Readonly<Record<string, string | null | undefined>>): MappedRow[];
/** Compares supplied values without mutating rows or configuration. */
export function compare(input: CompareInput): CompareResult;
/** UTF-8 BOM + comma-separated CRLF output with formula-prefix mitigation for strings. */
export function toCSV(headers: readonly string[], rows: readonly (Row | readonly (Scalar | null | undefined)[])[]): string;
