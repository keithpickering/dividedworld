/**
 * Acceptance (the summoned staff plan, Task 6): the mark under a post that says who read it and did not answer.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { renderInWorld } from '../test-world.tsx';
import { SeenMark, seenWords } from './SeenMark.tsx';

afterEach(cleanup);

describe('seenWords', () => {
  test('names one reader', () => {
    expect(seenWords(['ONTOPIC 5.0'])).toBe('Seen by ONTOPIC 5.0');
  });
  test('names two readers', () => {
    expect(seenWords(['ONTOPIC 5.0', 'QC-1000'])).toBe('Seen by ONTOPIC 5.0 and QC-1000');
  });
  test('names three readers', () => {
    expect(seenWords(['ONTOPIC 5.0', 'QC-1000', 'coolguy2003'])).toBe('Seen by ONTOPIC 5.0, QC-1000 and coolguy2003');
  });
  test('says a name once', () => {
    expect(seenWords(['ONTOPIC 5.0', 'QC-1000', 'ONTOPIC 5.0'])).toBe('Seen by ONTOPIC 5.0 and QC-1000');
  });
});

describe('SeenMark', () => {
  test('draws nothing where nobody read the post', () => {
    renderInWorld(
      <div data-testid="host">
        <SeenMark names={[]} />
      </div>,
    );
    expect(screen.getByTestId('host').innerHTML).toBe('');
  });
  test('is one button named for its readers, and shows their names when pressed', () => {
    const names = ['ONTOPIC 5.0', 'QC-1000'];
    renderInWorld(
      <div data-testid="host">
        <SeenMark names={names} />
      </div>,
    );
    expect(screen.getAllByRole('button')).toHaveLength(1);
    const button = screen.getByRole('button', { name: seenWords(names) });
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.click(button);
    expect(screen.getByRole('tooltip').textContent).toContain('Seen by ONTOPIC 5.0 and QC-1000');
  });
});
