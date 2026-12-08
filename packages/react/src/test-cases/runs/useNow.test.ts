import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useNow } from './useNow';

describe('useNow', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T10:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('lê a hora de novo a cada 30 s, e não antes', () => {
    const { result } = renderHook(() => useNow());
    const first = result.current.getTime();

    act(() => {
      vi.advanceTimersByTime(29_000);
    });
    expect(result.current.getTime()).toBe(first);

    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(result.current.getTime()).toBe(first + 30_000);
  });

  it('para de ler a hora quando a tela sai', () => {
    const { result, unmount } = renderHook(() => useNow());
    const first = result.current.getTime();
    unmount();
    act(() => {
      vi.advanceTimersByTime(120_000);
    });
    expect(result.current.getTime()).toBe(first);
  });
});
