// Saved Premium settings apply (the user has Premium) unless a test says otherwise.
let mockPremiumSettingsActive = true;
jest.mock('@/src/hooks/usePremiumSettingsActive', () => ({
  usePremiumSettingsActive: () => mockPremiumSettingsActive,
}));

import {
  useEpisodeSpoilers,
  useSpoilerProtection,
  useSpoilerReveal,
} from '@/src/hooks/useSpoilerProtection';
import { act, renderHook } from '@testing-library/react-native';

let mockPreferences: { blurPlotSpoilers?: boolean } | null = { blurPlotSpoilers: true };
let mockTracking: { episodes: Record<string, unknown> } | null | undefined = {
  episodes: { '1_1': {} },
};
const mockUseShowEpisodeTracking = jest.fn();

jest.mock('@/src/hooks/usePreferences', () => ({
  usePreferences: () => ({ preferences: mockPreferences }),
}));

jest.mock('@/src/hooks/useEpisodeTracking', () => ({
  useShowEpisodeTracking: (tvId: number) => {
    mockUseShowEpisodeTracking(tvId);
    return { data: mockTracking };
  },
}));

describe('useSpoilerProtection', () => {
  beforeEach(() => {
    mockPreferences = { blurPlotSpoilers: true };
    mockTracking = { episodes: { '1_1': {} } };
    mockUseShowEpisodeTracking.mockClear();
    mockPremiumSettingsActive = true;
  });

  it('stops applying when Premium ends, keeping the saved choice for later', () => {
    mockPremiumSettingsActive = false;
    expect(renderHook(() => useSpoilerProtection()).result.current.enabled).toBe(false);
    const { result } = renderHook(() => useEpisodeSpoilers(10));
    expect(result.current.isEpisodeHidden(1, 2)).toBe(false);
    expect(mockPreferences?.blurPlotSpoilers).toBe(true);

    mockPremiumSettingsActive = true;
    expect(renderHook(() => useSpoilerProtection()).result.current.enabled).toBe(true);
  });

  it('follows the saved setting', () => {
    expect(renderHook(() => useSpoilerProtection()).result.current.enabled).toBe(true);

    mockPreferences = null;
    expect(renderHook(() => useSpoilerProtection()).result.current.enabled).toBe(false);
  });

  it('checks episodes and seasons against the show tracking data', () => {
    const { result } = renderHook(() => useEpisodeSpoilers(10));

    expect(mockUseShowEpisodeTracking).toHaveBeenCalledWith(10);
    expect(result.current.isEpisodeHidden(1, 1)).toBe(false);
    expect(result.current.isEpisodeHidden(1, 2)).toBe(true);
    expect(result.current.isSeasonSummaryHidden(1, [1])).toBe(false);
    expect(result.current.isSeasonSummaryHidden(1, [1, 2])).toBe(true);
  });

  it('hides nothing when protection is off', () => {
    mockPreferences = { blurPlotSpoilers: false };
    const { result } = renderHook(() => useEpisodeSpoilers(10));

    expect(result.current.isEpisodeHidden(1, 2)).toBe(false);
  });

  it('hides every episode until tracking data loads', () => {
    mockTracking = undefined;
    const { result } = renderHook(() => useEpisodeSpoilers(10));

    expect(result.current.isEpisodeHidden(1, 1)).toBe(true);
  });

  it('remembers reveals for the life of the screen only', () => {
    const { result, unmount } = renderHook(() => useSpoilerReveal());

    expect(result.current.isRevealed('1_2')).toBe(false);
    act(() => result.current.reveal('1_2'));
    expect(result.current.isRevealed('1_2')).toBe(true);
    expect(result.current.isRevealed('1_3')).toBe(false);

    unmount();
    const fresh = renderHook(() => useSpoilerReveal());
    expect(fresh.result.current.isRevealed('1_2')).toBe(false);
  });
});
