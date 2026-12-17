import { describe, expect, it } from 'vitest';
import { addToast, removeToast } from '../toastStore';

describe('toastStore', () => {
  it('adds with defaults and caps the list', () => {
    let list = addToast([], { message: 'a' }, 1);
    list = addToast(list, { message: 'b', tone: 'error' }, 2);
    list = addToast(list, { message: 'c' }, 3);
    list = addToast(list, { message: 'd' }, 4);
    expect(list.map((t) => t.id)).toEqual([2, 3, 4]);
    expect(list[0].durationMs).toBe(6000);
    expect(list[1].tone).toBe('info');
  });

  it('removes by id', () => {
    const list = addToast([], { message: 'a' }, 1);
    expect(removeToast(list, 1)).toEqual([]);
  });
});
