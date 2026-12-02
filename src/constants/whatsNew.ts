import type { IconSvgElement } from '@/src/components/ui/AppIcon';
import { isPhoneCalendarAvailable } from '@/src/utils/phoneCalendar';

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
  /**
   * Shown only when this returns true: for a feature this build may not have (OTA updates also
   * reach older store builds).
   */
  isAvailable?: () => boolean;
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
 * strings in every locale. Set it to null to show nothing. Only one announcement is live at a
 * time, so anything announced since a user last opened the app should be in it (this one catches
 * up on everything since November).
 */
export const CURRENT_WHATS_NEW: WhatsNewAnnouncement | null = {
  id: '2026-12-catch-up',
  sections: [
    {
      id: 'add-to-calendar',
      titleKey: 'whatsNew.addToCalendar.title',
      descriptionKey: 'whatsNew.addToCalendar.description',
      visual: {
        type: 'image',
        source: require('@/assets/images/whats-new/add-to-calendar.png'),
      },
      // Store builds before the calendar module don't have the button.
      isAvailable: isPhoneCalendarAvailable,
    },
    {
      id: 'rewatches',
      titleKey: 'whatsNew.rewatches.title',
      descriptionKey: 'whatsNew.rewatches.description',
      visual: {
        type: 'image',
        source: require('@/assets/images/whats-new/rewatch-session.png'),
      },
    },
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
      id: 'lists',
      titleKey: 'whatsNew.lists.title',
      descriptionKey: 'whatsNew.lists.description',
      visual: {
        type: 'image',
        source: require('@/assets/images/whats-new/manual-order.png'),
      },
    },
    {
      id: 'undo',
      titleKey: 'whatsNew.undo.title',
      descriptionKey: 'whatsNew.undo.description',
      visual: {
        type: 'image',
        source: require('@/assets/images/whats-new/undo.png'),
      },
    },
  ],
};
