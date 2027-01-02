import { describe, expect, it } from 'vitest';
import { resolveEventHitterTeam } from '../courtHeatmapMath';

describe('resolveEventHitterTeam', () => {
  it('attributes BOUNCE events to the opponent of the landing side', () => {
    // nearSideTeam = 'B' => Team A is far, Team B is near
    expect(
      resolveEventHitterTeam({ type: 'BOUNCE', side: 'near', t: 5 }, 'B')
    ).toBe('A');
    expect(
      resolveEventHitterTeam({ type: 'BOUNCE', side: 'far', t: 5 }, 'B')
    ).toBe('B');
  });

  it('attributes HIT events directly to the hitting side', () => {
    // nearSideTeam = 'B' => Team A is far, Team B is near
    expect(
      resolveEventHitterTeam({ type: 'HIT', side: 'far', t: 5 }, 'B')
    ).toBe('A');
    expect(
      resolveEventHitterTeam({ type: 'HIT', side: 'near', t: 5 }, 'B')
    ).toBe('B');
  });

  it('flips hitter attribution after changeover timestamps', () => {
    // Before t=15: near=A, far=B. After t=15: near=B, far=A.
    expect(
      resolveEventHitterTeam({ type: 'BOUNCE', side: 'near', t: 10 }, 'A', [15])
    ).toBe('B');
    expect(
      resolveEventHitterTeam({ type: 'BOUNCE', side: 'near', t: 20 }, 'A', [15])
    ).toBe('A');
    expect(
      resolveEventHitterTeam({ type: 'HIT', side: 'far', t: 20 }, 'A', [15])
    ).toBe('A');
  });
});
