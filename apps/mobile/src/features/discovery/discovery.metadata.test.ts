import { describe, expect, it } from 'vitest';
import {
  compactMetadataWindow,
  prepareMetadataPage,
  type MetadataWindow,
} from './discovery.metadata';
import type { DiscoveryFilterPage } from './discovery.types';

const raw = (
  intents: string[],
  nextCursor: string | null,
  previousCursor: string | null,
): DiscoveryFilterPage => ({
  mode: 'catalog',
  intents,
  languages: [],
  nextCursor,
  previousCursor,
});

describe('metadata range retention', () => {
  it('compacts sparse ranges without losing boundaries, observed languages or progress', () => {
    const first = prepareMetadataPage({
      ...raw(['Advice'], 'A', null),
      languages: ['English'],
    });
    const second = prepareMetadataPage(
      { ...raw(['Advice'], 'B', 'A'), languages: ['Hindi'] },
      { after: 'A' },
      { pages: [first], pageParams: [undefined] },
    );
    const merged = compactMetadataWindow({
      pages: [first, second],
      pageParams: [undefined, { after: 'A' }],
    });
    expect(merged.pages).toHaveLength(1);
    expect(merged.pages[0]).toMatchObject({
      intents: ['Advice'],
      languages: ['English', 'Hindi'],
      previousCursor: null,
      nextCursor: 'B',
      continueForward: true,
      forwardTrail: ['A'],
    });
    const reverse = prepareMetadataPage(
      raw([], 'X', null),
      { before: 'A' },
      merged,
    );
    const restored = compactMetadataWindow({
      pages: [reverse, second],
      pageParams: [{ before: 'A' }, { after: 'A' }],
    });
    expect(restored.pages[0]).toMatchObject({
      previousCursor: null,
      nextCursor: 'B',
      continueBackward: true,
      sequence: 3,
    });
  });

  it('retains separate full ranges and returns stable identity when no compaction is needed', () => {
    const first = prepareMetadataPage(
      raw(
        Array.from({ length: 50 }, (_, i) => `Topic ${String(i)}`),
        'A',
        null,
      ),
    );
    const second = prepareMetadataPage(
      raw(['Another'], null, 'A'),
      { after: 'A' },
      { pages: [first], pageParams: [undefined] },
    );
    const data: MetadataWindow = {
      pages: [first, second],
      pageParams: [undefined, { after: 'A' }],
    };
    expect(compactMetadataWindow(data)).toBe(data);
  });

  it.each(['forward', 'backward'] as const)(
    'rejects a %s cursor cycle after sparse pages are merged',
    (direction) => {
      let cached: MetadataWindow = { pages: [], pageParams: [] };
      for (let i = 0; i < 20; i += 1) {
        const request = `cursor-${String(i)}`;
        const next = `cursor-${String(i + 1)}`;
        const cursor =
          direction === 'forward' ? { after: request } : { before: request };
        const page = prepareMetadataPage(
          raw(
            [],
            direction === 'forward' ? next : null,
            direction === 'backward' ? next : null,
          ),
          cursor,
          cached,
        );
        cached = compactMetadataWindow({
          pages:
            direction === 'forward'
              ? [...cached.pages, page]
              : [page, ...cached.pages],
          pageParams:
            direction === 'forward'
              ? [...cached.pageParams, cursor]
              : [cursor, ...cached.pageParams],
        });
        expect(cached.pages).toHaveLength(1);
        expect(page.forwardTrail.length).toBeLessThanOrEqual(5);
        expect(page.backwardTrail.length).toBeLessThanOrEqual(5);
      }
      const cursor =
        direction === 'forward'
          ? { after: 'cursor-20' }
          : { before: 'cursor-20' };
      expect(() =>
        prepareMetadataPage(
          raw(
            [],
            direction === 'forward' ? 'cursor-19' : null,
            direction === 'backward' ? 'cursor-19' : null,
          ),
          cursor,
          cached,
        ),
      ).toThrow('Please refresh');
    },
  );
});
