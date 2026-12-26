import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import LabelChips, { LabelChip } from '../../src/components/tasks/LabelChips';

const labels = ['Bug', 'Urgent', 'Frontend', 'Docs', 'Backend'].map((name, i) => ({
  id: i + 1,
  name,
  color: '#118B95',
}));

describe('LabelChips', () => {
  it('shows up to 3 labels and a "+N" counter for the rest', () => {
    render(<LabelChips labels={labels} />);

    expect(screen.getByText('Bug')).toBeInTheDocument();
    expect(screen.getByText('Frontend')).toBeInTheDocument();
    expect(screen.queryByText('Docs')).not.toBeInTheDocument();
    expect(screen.getByText('+2')).toHaveAttribute('title', 'Docs, Backend');
  });

  it('respects a custom maximum', () => {
    render(<LabelChips labels={labels} max={5} />);

    expect(screen.getByText('Backend')).toBeInTheDocument();
    expect(screen.queryByText(/^\+/)).not.toBeInTheDocument();
  });

  it('accepts labels in the API format', () => {
    render(<LabelChips labels={[{ label: labels[0] }]} />);

    expect(screen.getByText('Bug')).toBeInTheDocument();
  });

  it('renders nothing without labels', () => {
    const { container } = render(<LabelChips labels={[]} />);

    expect(container).toBeEmptyDOMElement();
  });
});

describe('LabelChip', () => {
  it('has no remove button unless onRemove is given', () => {
    render(<LabelChip label={labels[0]} />);

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('calls onRemove with the label when the remove button is clicked', async () => {
    const onRemove = vi.fn();
    render(<LabelChip label={labels[0]} onRemove={onRemove} />);

    await userEvent.click(screen.getByRole('button', { name: 'Remove label Bug' }));

    expect(onRemove).toHaveBeenCalledWith(labels[0]);
  });
});
