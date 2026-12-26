import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import PasswordPolicy from '../../src/components/PasswordPolicy';

describe('PasswordPolicy', () => {
  it('lists the requirements while the password is still weak', () => {
    render(<PasswordPolicy password="abc" />);

    expect(screen.getByText('Password requirements:')).toBeInTheDocument();
    expect(screen.getByText('At least 8 characters')).not.toHaveClass('line-through');
    expect(screen.getByText('One lowercase letter')).toHaveClass('line-through');
  });

  it('confirms when every rule is met', () => {
    render(<PasswordPolicy password="Strong#Pass1" />);

    expect(screen.getByText('✓ Strong password ready!')).toBeInTheDocument();
  });

  it.each([
    ['no uppercase letter', 'weak#pass1', 'One uppercase letter'],
    ['no number', 'Weak#Passw', 'One number'],
    ['no special character', 'WeakPass12', 'One special character'],
  ])('flags a password with %s', (_case, password, unmetRule) => {
    render(<PasswordPolicy password={password} />);

    expect(screen.getByText(unmetRule)).not.toHaveClass('line-through');
    expect(screen.queryByText('✓ Strong password ready!')).not.toBeInTheDocument();
  });
});
