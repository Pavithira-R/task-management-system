import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PRIORITY_CONFIG, STATUS_CONFIG, formatDate, relativeTime, truncate } from '../../src/utils/helpers';

describe('STATUS_CONFIG and PRIORITY_CONFIG', () => {
  it('has a display label for every task status the backend uses', () => {
    expect(Object.keys(STATUS_CONFIG)).toEqual(['BACKLOG', 'TODO', 'IN_PROGRESS', 'COMPLETED']);
    Object.values(STATUS_CONFIG).forEach((status) => expect(status.label).toBeTruthy());
  });

  it('has a display label for every priority', () => {
    expect(Object.keys(PRIORITY_CONFIG)).toEqual(['LOW', 'MEDIUM', 'HIGH']);
  });
});

describe('formatDate', () => {
  it('formats a date as "Mon D, YYYY"', () => {
    expect(formatDate('2026-06-13T12:00:00')).toBe('Jun 13, 2026');
  });

  it.each([null, undefined, ''])('shows a dash for an empty value (%s)', (value) => {
    expect(formatDate(value)).toBe('—');
  });
});

describe('truncate', () => {
  it('leaves short text unchanged', () => {
    expect(truncate('Short text', 20)).toBe('Short text');
  });

  it('cuts long text and adds an ellipsis', () => {
    expect(truncate('abcdefghij', 5)).toBe('abcde…');
  });

  it('uses 90 characters as the default limit', () => {
    expect(truncate('x'.repeat(90))).toHaveLength(90);
    expect(truncate('x'.repeat(91))).toHaveLength(91); // 90 characters + "…"
  });

  it('returns an empty string for an empty value', () => {
    expect(truncate(null)).toBe('');
  });
});

describe('relativeTime', () => {
  const NOW = new Date('2026-12-21T12:00:00Z');
  const ago = (ms) => new Date(NOW.getTime() - ms).toISOString();
  const MINUTE = 60 * 1000;
  const HOUR = 60 * MINUTE;
  const DAY = 24 * HOUR;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    [30 * 1000, 'just now'],
    [5 * MINUTE, '5m ago'],
    [3 * HOUR, '3h ago'],
    [2 * DAY, '2d ago'],
    [65 * DAY, '2mo ago'],
  ])('shows %i ms ago as "%s"', (ms, expected) => {
    expect(relativeTime(ago(ms))).toBe(expected);
  });

  it('returns an empty string for an empty value', () => {
    expect(relativeTime(undefined)).toBe('');
  });
});
