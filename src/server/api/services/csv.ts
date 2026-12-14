// Plain CSV (RFC 4180): quoted fields may hold commas, quotes and line breaks.

// Spreadsheets run cells starting with these as formulas, so they get a leading apostrophe
const FORMULA = /^'*[=+\-@\t\r]/;

export const safeText = (value: string) => (FORMULA.test(value) ? `'${value}` : value);
export const readText = (value: string) => (value.startsWith("'") && FORMULA.test(value.slice(1)) ? value.slice(1) : value);

export function toCsv(rows: string[][]): string {
  return rows.map((row) => row.map((v) => (/[",\r\n]/.test(v) ? `"${v.replaceAll("\"", "\"\"")}"` : v)).join(",")).join("\r\n") + "\r\n";
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], value = "", quoted = false;
  const input = text.replace(/^﻿/, "");
  // Some spreadsheets save with semicolons
  const separator = /^[^\r\n,]*;/.test(input) ? ";" : ",";

  for (let i = 0; i < input.length; i++) {
    const char = input[i]!;
    if (quoted) {
      if (char !== "\"") value += char;
      else if (input[i + 1] === "\"") { value += char; i++; }
      else quoted = false;
    } else if (char === "\"") quoted = true;
    else if (char === separator) { row.push(value); value = ""; }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[i + 1] === "\n") i++;
      row.push(value);
      rows.push(row);
      row = []; value = "";
    } else value += char;
  }
  if (value || row.length) rows.push([...row, value]);
  return rows.filter((r) => r.some(Boolean));
}
