import { plainText } from "./issue-text.ts";
export function hasFieldValue(value: unknown): boolean {
  if (value && typeof value === "object" && (value as { type?: string }).type === "doc") return plainText(value).trim().length > 0;
  return value !== null && value !== undefined && value !== "" && (!Array.isArray(value) || value.some(hasFieldValue)) && (typeof value !== "object" || Array.isArray(value) || Object.keys(value).length > 0);
}
export function displayFieldValue(value: unknown, depth = 0): string {
  if (value == null || value === "") return "Not set";
  if (typeof value !== "object") return String(value);
  if (depth > 8) return JSON.stringify(value);
  if (Array.isArray(value)) return value.map((item) => displayFieldValue(item, depth + 1)).join(", ") || "Not set";
  const row = value as Record<string, unknown>;
  if (row.type === "doc") return plainText(row);
  for (const key of ["displayName", "value", "name", "summary", "key"]) {
    if (typeof row[key] === "string" || typeof row[key] === "number") return String(row[key]);
  }
  return JSON.stringify(value, null, 2);
}
