import { describe, expect, it } from 'vitest';
import { AttachmentIdParamSchema } from '../../../src/validators/attachment.validation';

describe('AttachmentIdParamSchema', () => {
  it('accepts a numeric ID', () => {
    expect(AttachmentIdParamSchema.safeParse({ id: '42' }).success).toBe(true);
  });

  it('rejects an ID that is not a number', () => {
    const result = AttachmentIdParamSchema.safeParse({ id: 'abc' });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0].message).toBe('ID must be a valid number');
  });
});
