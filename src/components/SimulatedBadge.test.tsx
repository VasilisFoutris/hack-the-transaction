import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AnswerBadge } from './SimulatedBadge';

const html = (replayed: boolean, seed: boolean) => renderToStaticMarkup(<AnswerBadge replayed={replayed} seed={seed} />);

describe('AnswerBadge', () => {
  it('shows Simulated for a seed answer written by hand', () => {
    expect(html(true, true)).toContain('Simulated');
  });

  it('shows Replayed only for a recording a live call wrote', () => {
    expect(html(true, false)).toContain('Replayed');
  });

  it('shows nothing for a live answer', () => {
    expect(html(false, false)).toBe('');
  });
});
