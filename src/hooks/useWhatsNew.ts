import { CURRENT_WHATS_NEW, type WhatsNewAnnouncement } from '@/src/constants/whatsNew';
import { markWhatsNewSeen, shouldShowWhatsNew } from '@/src/services/whatsNewService';
import { useCallback, useEffect, useMemo, useState } from 'react';

/**
 * The current announcement with only the sections this build can show (a section can be for a
 * feature older store builds don't have); null when none are left.
 */
export function getShownAnnouncement(
  announcement: WhatsNewAnnouncement | null = CURRENT_WHATS_NEW
): WhatsNewAnnouncement | null {
  if (!announcement) return null;
  const sections = announcement.sections.filter((section) => section.isAvailable?.() ?? true);
  return sections.length > 0 ? { ...announcement, sections } : null;
}

// Decided once per launch and shared, so the sheet (shown over the first tab) and Home's review
// prompt agree: once the sheet marks the announcement seen, a fresh read would say "don't show"
// and Home could interrupt again in the same launch.
let launchDecision: { id: string; promise: Promise<boolean> } | null = null;

function decideForThisLaunch(announcementId: string): Promise<boolean> {
  if (launchDecision?.id !== announcementId) {
    launchDecision = { id: announcementId, promise: shouldShowWhatsNew(announcementId) };
  }
  return launchDecision.promise;
}

/** Tests only: forget this launch's decision. */
export function resetWhatsNewLaunchDecision(): void {
  launchDecision = null;
}

/** Decides whether this launch shows the current announcement (the same answer everywhere). */
export function useWhatsNew() {
  // Fixed for the build, so worked out once per use.
  const announcement = useMemo(() => getShownAnnouncement(CURRENT_WHATS_NEW), []);
  // Null while checking. Stays true after dismissal, so it describes the whole session.
  const [shouldShow, setShouldShow] = useState<boolean | null>(announcement ? null : false);

  useEffect(() => {
    if (!announcement) return;

    let isCancelled = false;
    void decideForThisLaunch(announcement.id).then((result) => {
      if (!isCancelled) setShouldShow(result);
    });

    return () => {
      isCancelled = true;
    };
  }, [announcement]);

  return {
    announcement: shouldShow ? announcement : null,
    shouldShow,
    markSeen: () => {
      if (announcement) void markWhatsNewSeen(announcement.id);
    },
  };
}

/**
 * Settings > General > What's New: shows the current announcement again on demand. Unavailable
 * when there's no announcement. Closing it marks it seen, so Home doesn't show it again.
 */
export function useWhatsNewOnDemand() {
  // Fixed for the build, so worked out once per use.
  const announcement = useMemo(() => getShownAnnouncement(CURRENT_WHATS_NEW), []);
  const [isOpen, setIsOpen] = useState(false);

  const open = useCallback(() => setIsOpen(true), []);
  const handleDismiss = useCallback(() => {
    setIsOpen(false);
    if (announcement) void markWhatsNewSeen(announcement.id);
  }, [announcement]);

  return {
    /** Null when there's nothing to show, so the row can hide. */
    open: announcement ? open : undefined,
    /** The announcement while open; mount the sheet only then, so each open presents it anew. */
    openAnnouncement: isOpen ? announcement : null,
    handleDismiss,
  };
}
