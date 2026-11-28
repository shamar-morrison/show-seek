import {
  BORDER_RADIUS,
  BUTTON_HEIGHT,
  COLORS,
  FONT_FAMILY,
  FONT_SIZE,
  SPACING,
  hexToRGBA,
} from '@/src/constants/theme';
import { useThemedStyles } from '@/src/hooks/useThemedStyles';

export const useSeasonScreenStyles = () =>
  useThemedStyles(({ accentColor }) => ({
    backButton: {
      padding: SPACING.m,
    },
    backButtonText: {
      color: accentColor,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: SPACING.m,
      paddingBottom: SPACING.m,
      paddingTop: SPACING.s,
      backgroundColor: COLORS.background,
      borderBottomWidth: 1,
      borderBottomColor: COLORS.surfaceLight,
    },
    headerButton: {
      padding: SPACING.s,
      marginRight: SPACING.s,
    },
    headerContent: {
      flex: 1,
    },
    headerTitle: {
      fontSize: FONT_SIZE.l,
      fontFamily: FONT_FAMILY.bold,
      color: COLORS.white,
    },
    headerSubtitle: {
      fontSize: FONT_SIZE.s,
      color: COLORS.textSecondary,
    },
    headerActionButton: {
      padding: SPACING.s,
      marginLeft: SPACING.s,
      borderRadius: BORDER_RADIUS.m,
      alignItems: 'center',
      justifyContent: 'center',
    },
    headerActionButtonDisabled: {
      opacity: 0.35,
    },
    scrollView: {
      flex: 1,
    },
    seasonsListContent: {
      paddingBottom: SPACING.m,
    },
    seasonContainer: {
      marginBottom: SPACING.m,
      backgroundColor: COLORS.surface,
    },
    seasonContainerExpandedHeaderOnly: {
      marginBottom: 0,
    },
    seasonHeader: {
      flexDirection: 'row',
      padding: SPACING.m,
      alignItems: 'center',
    },
    seasonPoster: {
      width: 70,
      height: 105,
      borderRadius: BORDER_RADIUS.s,
      marginRight: SPACING.m,
    },
    seasonInfo: {
      flex: 1,
    },
    seasonTitle: {
      fontSize: FONT_SIZE.m,
      fontFamily: FONT_FAMILY.bold,
      color: COLORS.white,
      marginBottom: 4,
    },
    seasonMeta: {
      fontSize: FONT_SIZE.s,
      color: COLORS.textSecondary,
      marginBottom: 4,
    },
    seasonOverview: {
      fontSize: FONT_SIZE.s,
      color: COLORS.textSecondary,
      lineHeight: 18,
    },
    seasonProgressContainer: {
      marginTop: SPACING.s,
    },
    seasonActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.s,
    },
    markAllButton: {
      backgroundColor: accentColor,
      paddingVertical: SPACING.xs,
      paddingHorizontal: SPACING.s,
      borderRadius: BORDER_RADIUS.s,
    },
    markAllButtonDisabled: {
      opacity: 0.7,
    },
    markAllText: {
      color: COLORS.white,
      fontSize: FONT_SIZE.xs,
      fontFamily: FONT_FAMILY.semiBold,
    },
    seasonFullOverview: {
      fontSize: FONT_SIZE.s,
      color: COLORS.textSecondary,
      lineHeight: 20,
      paddingHorizontal: SPACING.m,
      paddingBottom: SPACING.m,
    },
    seasonExpandedContentRow: {
      backgroundColor: COLORS.surface,
    },
    seasonExpandedActionsRow: {
      flexDirection: 'row',
      gap: SPACING.s,
      paddingHorizontal: SPACING.m,
      paddingBottom: SPACING.m,
    },
    seasonActionButton: {
      flex: 1,
      height: BUTTON_HEIGHT,
      backgroundColor: 'rgba(255, 255, 255, 0.06)',
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.2)',
      borderRadius: BORDER_RADIUS.m,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
    },
    seasonActionButtonActive: {
      backgroundColor: hexToRGBA(accentColor, 0.15),
      borderColor: hexToRGBA(accentColor, 0.5),
    },
    seasonActionButtonDisabled: {
      opacity: 0.7,
    },
    seasonActionButtonText: {
      color: COLORS.white,
      fontSize: FONT_SIZE.s,
      fontFamily: FONT_FAMILY.semiBold,
    },
    seasonActionButtonTextActive: {
      color: accentColor,
    },
    seasonActionButtonContent: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    episodesContainer: {
      paddingTop: SPACING.s,
      backgroundColor: COLORS.surface,
    },
    episodesLoadingContainer: {
      paddingVertical: SPACING.xl,
      alignItems: 'center',
      justifyContent: 'center',
    },
    episodeCard: {
      marginBottom: SPACING.m,
      paddingHorizontal: SPACING.m,
      backgroundColor: COLORS.surface,
    },
    episodeStill: {
      width: '100%',
      aspectRatio: 16 / 9,
      borderRadius: BORDER_RADIUS.m,
      marginBottom: SPACING.s,
      backgroundColor: COLORS.surfaceLight,
    },
    episodeInfo: {
      paddingHorizontal: SPACING.s,
    },
    episodeHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 4,
    },
    episodeNumber: {
      fontSize: FONT_SIZE.xs,
      color: accentColor,
      fontFamily: FONT_FAMILY.semiBold,
    },
    ratingsContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.s,
    },
    episodeRating: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    ratingText: {
      fontSize: FONT_SIZE.xs,
      color: COLORS.warning,
      fontFamily: FONT_FAMILY.semiBold,
    },
    episodeTitle: {
      fontSize: FONT_SIZE.m,
      fontFamily: FONT_FAMILY.bold,
      color: COLORS.white,
      marginBottom: 4,
    },
    episodeTitleHidden: {
      color: COLORS.textSecondary,
      fontFamily: FONT_FAMILY.medium,
      fontStyle: 'italic',
    },
    episodeMeta: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.s,
      marginBottom: SPACING.s,
    },
    metaItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    metaText: {
      fontSize: FONT_SIZE.xs,
      color: COLORS.textSecondary,
    },
    episodeOverview: {
      fontSize: FONT_SIZE.s,
      color: COLORS.textSecondary,
      lineHeight: 20,
    },
    episodeStillContainer: {
      position: 'relative',
    },
    watchedOverlay: {
      position: 'absolute',
      top: SPACING.s,
      right: SPACING.s,
      backgroundColor: COLORS.success,
      borderRadius: BORDER_RADIUS.round,
      padding: SPACING.xs,
      zIndex: 1,
    },
    episodeStillWatched: {
      opacity: 0.5,
    },
    watchButton: {
      backgroundColor: accentColor,
      paddingVertical: SPACING.s,
      paddingHorizontal: SPACING.m,
      borderRadius: BORDER_RADIUS.m,
      alignItems: 'center',
      marginTop: SPACING.s,
    },
    watchedButton: {
      backgroundColor: COLORS.surfaceLight,
      borderWidth: 1,
      borderColor: COLORS.success,
    },
    disabledButton: {
      backgroundColor: COLORS.surfaceLight,
      opacity: 0.5,
    },
    watchButtonText: {
      color: COLORS.white,
      fontSize: FONT_SIZE.s,
      fontFamily: FONT_FAMILY.semiBold,
    },
  }));
