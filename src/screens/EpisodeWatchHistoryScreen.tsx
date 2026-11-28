import { WatchHistoryList, type WatchHistoryEntry } from '@/src/components/WatchHistoryList';
import { FullScreenLoading } from '@/src/components/ui/FullScreenLoading';
import Toast, { type ToastRef } from '@/src/components/ui/Toast';
import { useEpisodeWatchActions, useEpisodeWatches } from '@/src/hooks/useEpisodeRewatches';
import { screenStyles } from '@/src/styles/screenStyles';
import { parseEpisodeRouteParams } from '@/src/utils/episodeRouteParams';
import { Stack, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

/** Every watch of one episode, with each date editable or deletable (like a movie's). */
export default function EpisodeWatchHistoryScreen() {
  const { t } = useTranslation();
  const toastRef = useRef<ToastRef>(null);
  const { id, seasonNum, episodeNum, title } = useLocalSearchParams<{
    id: string;
    seasonNum: string;
    episodeNum: string;
    title?: string;
  }>();
  const { tvId, seasonNumber, episodeNumber, hasValidEpisodeRoute } = parseEpisodeRouteParams({
    id,
    seasonNum,
    episodeNum,
  });
  const showId = hasValidEpisodeRoute ? tvId : 0;

  const { watches, isLoading } = useEpisodeWatches(showId, seasonNumber, episodeNumber);
  const { deleteWatch, editWatch } = useEpisodeWatchActions(showId, seasonNumber, episodeNumber);

  const instances = useMemo<WatchHistoryEntry[]>(
    () => watches.map((watch) => ({ id: watch.id, watchedAt: new Date(watch.watchedAt) })),
    [watches]
  );

  // "Show S1E2 • Watch History"; the caller passes the show and episode code.
  const headerTitle = title ? `${title} • ${t('watched.watchHistory')}` : t('watched.watchHistory');

  const showSaveError = useCallback(
    (error: unknown) => {
      console.error('[EpisodeWatchHistoryScreen] Failed to save watch', error);
      toastRef.current?.show(t('errors.saveFailed'));
    },
    [t]
  );

  const handleDeleteInstance = useCallback(
    (instanceId: string) => {
      deleteWatch(instanceId).catch(showSaveError);
    },
    [deleteWatch, showSaveError]
  );

  const handleEditInstance = useCallback(
    (instanceId: string, newDate: Date) => {
      editWatch(instanceId, newDate).catch(showSaveError);
    },
    [editWatch, showSaveError]
  );

  return (
    <View style={screenStyles.container}>
      <Stack.Screen options={{ title: headerTitle }} />
      {isLoading ? (
        <FullScreenLoading />
      ) : (
        <WatchHistoryList
          instances={instances}
          isLoading={isLoading}
          lastWatchDeleteMessage={t('watched.deleteOnlyEpisodeWatchConfirm')}
          onDeleteInstance={handleDeleteInstance}
          onEditInstance={handleEditInstance}
        />
      )}
      <Toast ref={toastRef} />
    </View>
  );
}
