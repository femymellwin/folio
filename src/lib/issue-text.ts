// Browser-safe rendering of Jira comment documents; no server transport imports.
export function plainText(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(plainText).join("");
  if (value && typeof value === "object") {
    const node = value as { text?: unknown; type?: string; content?: unknown };
    if (typeof node.text === "string") return node.text;
    const inner = plainText(node.content);
    return inner + (["paragraph", "heading", "listItem", "hardBreak"].includes(node.type ?? "") ? "\n" : "");
  }
  return "";
}
