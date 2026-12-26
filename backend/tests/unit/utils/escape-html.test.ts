import { describe, expect, it } from 'vitest';
import { escapeHtml } from '../../../src/utils/escapeHtml';

describe('escapeHtml', () => {
  it('turns HTML characters into plain text', () => {
    expect(escapeHtml(`<a href="https://evil.example">Click</a> & 'win'`)).toBe(
      '&lt;a href=&quot;https://evil.example&quot;&gt;Click&lt;/a&gt; &amp; &#39;win&#39;'
    );
  });

  it('leaves normal text unchanged', () => {
    expect(escapeHtml('Jane Smith-O Neil, jane@example.com')).toBe('Jane Smith-O Neil, jane@example.com');
  });

  it('handles missing values', () => {
    expect(escapeHtml(undefined)).toBe('');
    expect(escapeHtml(null)).toBe('');
  });
});
