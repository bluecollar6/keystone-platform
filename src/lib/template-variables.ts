/**
 * Supported template variables and their sample values for preview.
 *
 * NOTE: A copy of this constant also exists in convex/templates.ts for server-side use.
 * Convex modules cannot import from src/, so the constant is duplicated.
 * If you add new variables, update both files.
 */
export const TEMPLATE_VARIABLES: Record<string, string> = {
  "{{firstName}}": "John",
  "{{lastName}}": "Smith",
  "{{spouseName}}": "Jane",
  "{{agentName}}": "Agent Name",
  "{{agentPhone}}": "(555) 123-4567",
  "{{agentEmail}}": "agent@example.com",
  "{{companyName}}": "Acme Realty",
};

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Replace every known {{variable}} with its sample value, for previews only. */
export function fillTemplateSample(text: string): string {
  return Object.entries(TEMPLATE_VARIABLES).reduce(
    (result, [token, sample]) => result.split(token).join(escapeHtml(sample)),
    text,
  );
}
