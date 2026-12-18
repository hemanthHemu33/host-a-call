import { describe, expect, it } from 'vitest';
import type { DiscoveryHost, DiscoveryHostPage } from './discovery.types';
import { compactHostWindow } from './discovery.host-window';

const host = (id: string): DiscoveryHost => ({
  id,
  displayName: id,
  language: 'English',
  languages: ['English'],
  availability: 'online',
  rank: 'bronze',
  rating: null,
  voiceRate: { currency: 'INR', amountPaise: 500 },
  videoRate: { currency: 'INR', amountPaise: 1000 },
});
const page = (
  hosts: DiscoveryHost[],
  previousCursor: string | null,
  nextCursor: string | null,
): DiscoveryHostPage => ({
  hosts,
  previousCursor,
  nextCursor,
  nextEmpty: hosts.length === 0,
  previousEmpty: hosts.length === 0,
});

describe('Host discovery range compaction', () => {
  it('keeps cards and outside cursors while crossing empty ranges in either direction', () => {
    const first = page([host('A')], null, 'one');
    const empty = page([], 'two', 'three');
    const forward = compactHostWindow({
      pages: [first, empty],
      pageParams: [undefined, { before: 'one' }],
    });
    expect(forward.pages).toHaveLength(1);
    expect(forward.pages[0]).toMatchObject({
      hosts: [host('A')],
      previousCursor: null,
      nextCursor: 'three',
      nextEmpty: true,
      previousEmpty: false,
    });
    expect(forward.pageParams).toEqual([undefined]);
    const reverse = compactHostWindow({
      pages: [page([], null, 'older'), page([host('B')], 'middle', null)],
      pageParams: [{ after: 'middle' }, { before: 'later' }],
    });
    expect(reverse.pages[0]).toMatchObject({
      hosts: [host('B')],
      previousCursor: null,
      nextCursor: null,
      previousEmpty: true,
      nextEmpty: false,
    });
    expect(reverse.pageParams).toEqual([{ after: 'middle' }]);
  });

  it('retains full pages separately and returns stable identity when no merge fits', () => {
    const data = {
      pages: [
        page(
          Array.from({ length: 50 }, (_, i) => host(String(i))),
          null,
          'one',
        ),
        page([host('extra')], 'two', null),
      ],
      pageParams: [undefined, { before: 'one' }],
    };
    expect(compactHostWindow(data)).toBe(data);
  });

  it('deduplicates overlapping data without losing the latest right-hand card', () => {
    const updated = { ...host('A'), displayName: 'Current name' };
    const result = compactHostWindow({
      pages: [
        page([host('A')], null, 'one'),
        page([updated, host('B')], 'two', null),
      ],
      pageParams: [undefined, { before: 'one' }],
    });
    expect(result.pages[0]?.hosts).toEqual([updated, host('B')]);
  });
});
