const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/**
 * Makes text safe to place inside HTML (for example in an email), so characters like < and "
 * are shown as text instead of being read as HTML tags or attributes.
 * Use it for anything a user typed, such as names and email addresses.
 */
export const escapeHtml = (value: unknown): string =>
  String(value ?? '').replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
