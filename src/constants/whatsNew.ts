import type { IconSvgElement } from '@/src/components/ui/AppIcon';

export type WhatsNewVisual =
  /** A 3:2 screenshot or artwork from `assets/images/whats-new`. */
  | { type: 'image'; source: number }
  | { type: 'icon'; icon: IconSvgElement }
  /** Another service's logo, an arrow, then the ShowSeek logo. */
  | { type: 'syncLogos'; source: number };

export interface WhatsNewSection {
  id: string;
  titleKey: string;
  descriptionKey: string;
  visual: WhatsNewVisual;
}

export interface WhatsNewAnnouncement {
  /** Must be new for each announcement. Users who have seen this ID never see it again. */
  id: string;
  sections: readonly WhatsNewSection[];
}

/**
 * The announcement existing users see once, on Home.
 *
 * To announce something new: replace this with a new `id` and sections, and swap the `whatsNew`
 * strings in every locale. Set it to null to show nothing.
 */
export const CURRENT_WHATS_NEW: WhatsNewAnnouncement | null = {
  // Not interested, episode spoiler protection and episode rewatches ship together.
  id: '2026-11-not-interested-spoilers-rewatches',
  sections: [
    {
      id: 'not-interested',
      titleKey: 'whatsNew.notInterested.title',
      descriptionKey: 'whatsNew.notInterested.description',
      visual: {
        type: 'image',
        source: require('@/assets/images/whats-new/not-interested.png'),
      },
    },
    {
      id: 'spoiler-protection',
      titleKey: 'whatsNew.spoilerProtection.title',
      descriptionKey: 'whatsNew.spoilerProtection.description',
      visual: {
        type: 'image',
        source: require('@/assets/images/whats-new/spoiler-protection.png'),
      },
    },
    {
      id: 'episode-rewatches',
      titleKey: 'whatsNew.episodeRewatches.title',
      descriptionKey: 'whatsNew.episodeRewatches.description',
      visual: {
        type: 'image',
        source: require('@/assets/images/whats-new/episode-rewatches.png'),
      },
    },
  ],
};
