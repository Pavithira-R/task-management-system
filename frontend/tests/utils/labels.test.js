import { describe, expect, it } from 'vitest';
import { LABEL_COLORS, toLabelList } from '../../src/utils/labels';

describe('toLabelList', () => {
  const bug = { id: 1, name: 'Bug', color: '#EF4444' };

  it('unwraps labels in the API format ([{ label: {...} }])', () => {
    expect(toLabelList([{ label: bug }])).toEqual([bug]);
  });

  it('keeps a plain list of labels as it is', () => {
    expect(toLabelList([bug])).toEqual([bug]);
  });

  it.each([null, undefined])('returns an empty list for %s', (value) => {
    expect(toLabelList(value)).toEqual([]);
  });
});

describe('LABEL_COLORS', () => {
  it('only contains 6-digit hex colors, which the backend accepts', () => {
    LABEL_COLORS.forEach((color) => expect(color).toMatch(/^#[0-9A-F]{6}$/i));
  });
});
