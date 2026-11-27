import CastCrewScreen from '@/src/screens/CastCrewScreen';
import { parseEpisodeRouteParams } from '@/src/utils/episodeRouteParams';
import { useLocalSearchParams } from 'expo-router';
import React, { useMemo } from 'react';

export default function EpisodeCastScreen() {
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
  const episode = useMemo(() => ({ seasonNumber, episodeNumber }), [seasonNumber, episodeNumber]);

  // An invalid route leaves the query disabled, which falls through to the error state.
  return (
    <CastCrewScreen
      id={hasValidEpisodeRoute ? tvId : 0}
      type="tv"
      mediaTitle={title}
      episode={episode}
    />
  );
}
