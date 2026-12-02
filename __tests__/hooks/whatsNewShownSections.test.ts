import { CURRENT_WHATS_NEW, type WhatsNewSection } from '@/src/constants/whatsNew';
import { getShownAnnouncement } from '@/src/hooks/useWhatsNew';
import { isPhoneCalendarAvailable } from '@/src/utils/phoneCalendar';

const section = (id: string, isAvailable?: () => boolean): WhatsNewSection => ({
  id,
  titleKey: `${id}.title`,
  descriptionKey: `${id}.description`,
  visual: { type: 'image', source: 1 },
  ...(isAvailable ? { isAvailable } : {}),
});

describe('getShownAnnouncement', () => {
  it("leaves out sections for features this build doesn't have", () => {
    const shown = getShownAnnouncement({
      id: 'catch-up',
      sections: [
        section('calendar', () => false),
        section('rewatches'),
        section('undo', () => true),
      ],
    });

    expect(shown?.id).toBe('catch-up');
    expect(shown?.sections.map((item) => item.id)).toEqual(['rewatches', 'undo']);
  });

  it('shows nothing when no section is left, or without an announcement', () => {
    expect(getShownAnnouncement({ id: 'x', sections: [section('a', () => false)] })).toBeNull();
    expect(getShownAnnouncement(null)).toBeNull();
  });
});

describe('the catch-up announcement', () => {
  it('opens with Add to calendar, shown only on builds that have it', () => {
    const [first] = CURRENT_WHATS_NEW?.sections ?? [];
    expect(first.id).toBe('add-to-calendar');
    expect(first.isAvailable).toBe(isPhoneCalendarAvailable);

    // Jest runs as a build without the calendar module.
    expect(getShownAnnouncement()?.sections.map((item) => item.id)).toEqual([
      'rewatches',
      'not-interested',
      'spoiler-protection',
      'lists',
      'undo',
    ]);
  });
});
