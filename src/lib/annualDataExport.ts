export interface AnnualYearFields {
  year?: string | number | null;
  archived_year?: string | number | null;
  date?: string | number | null;
  created_at?: string | null;
}

const valueAsText = (value: unknown) => (value === null || value === undefined ? "" : String(value).trim());

function yearFieldMatches(value: unknown, year: string) {
  const text = valueAsText(value);
  return text === year || text.startsWith(`${year}-`);
}

function yearFromDate(value: unknown): string | null {
  const match = valueAsText(value).match(/(?:^|\D)((?:19|20)\d{2})(?=$|\D)/);
  return match?.[1] ?? null;
}

function yearFromTimestampInIndia(value: string): string | null {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en", { year: "numeric", timeZone: "Asia/Kolkata" }).format(date);
}

/** Matches an annual row by its archived year, explicit year/date, then IST creation year. */
export function matchesAnnualYear(row: AnnualYearFields, selectedYear: string): boolean {
  if (!/^\d{4}$/.test(selectedYear)) return false;
  if (valueAsText(row.archived_year)) return yearFieldMatches(row.archived_year, selectedYear);
  if (valueAsText(row.year)) return yearFieldMatches(row.year, selectedYear);

  const dateYear = yearFromDate(row.date);
  if (dateYear) return dateYear === selectedYear;
  if (valueAsText(row.date)) return false;

  return row.created_at ? yearFromTimestampInIndia(row.created_at) === selectedYear : false;
}

export function escapeReportHtml(value: unknown): string {
  return valueAsText(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]!);
}