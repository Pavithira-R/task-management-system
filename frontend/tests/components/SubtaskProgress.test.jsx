import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import SubtaskProgress from '../../src/components/tasks/SubtaskProgress';

const items = (...done) => done.map((isCompleted, i) => ({ id: i + 1, title: `Item ${i + 1}`, isCompleted }));

describe('SubtaskProgress', () => {
  it('shows how many checklist items are done', () => {
    render(<SubtaskProgress subtasks={items(true, false, true)} />);

    expect(screen.getByText('☑ 2/3')).toBeInTheDocument();
    expect(screen.getByTitle('Checklist: 2 of 3 done')).toBeInTheDocument();
  });

  it('fills the bar to the completed percentage', () => {
    const { container } = render(<SubtaskProgress subtasks={items(true, false, false, false)} />);

    expect(container.querySelector('[style]')).toHaveStyle({ width: '25%' });
  });

  it('turns green when every item is done', () => {
    const { container } = render(<SubtaskProgress subtasks={items(true, true)} />);

    expect(container.querySelector('[style]')).toHaveClass('bg-emerald-500');
  });

  it.each([[[]], [undefined]])('renders nothing when there are no items (%j)', (subtasks) => {
    const { container } = render(<SubtaskProgress subtasks={subtasks} />);

    expect(container).toBeEmptyDOMElement();
  });
});
