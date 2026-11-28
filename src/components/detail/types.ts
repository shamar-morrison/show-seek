import { CastMember, CrewMember, Episode, TVShowDetails, Video } from '@/src/api/tmdb';
import type { PersonFavoriteTarget } from '@/src/hooks/usePersonFavoriteSheet';
import { ViewStyle } from 'react-native';

export interface WatchProvider {
  provider_id: number;
  provider_name: string;
  logo_path: string;
}

export interface WatchProviders {
  flatrate?: WatchProvider[];
  rent?: WatchProvider[];
  buy?: WatchProvider[];
}

export interface SimilarMediaItem {
  id: number;
  title?: string; // For movies
  name?: string; // For TV shows
  original_title?: string; // For movies
  original_name?: string; // For TV shows
  poster_path: string | null;
  release_date?: string; // For movies
  first_air_date?: string; // For TV shows
  vote_average: number;
}

export interface BackdropImage {
  file_path: string;
}

export interface ReviewAuthorDetails {
  avatar_path: string | null;
  rating: number | null;
}

export interface Review {
  id: string;
  author: string;
  author_details: ReviewAuthorDetails;
  content: string;
  created_at: string;
  updated_at: string;
}

// Component Props Interfaces
export interface WatchProvidersSectionProps {
  watchProviders: WatchProviders | null | undefined;
  link?: string;
  style?: ViewStyle;
}

export interface CastSectionProps {
  cast: CastMember[];
  onCastPress: (personId: number) => void;
  onCastLongPress?: (person: PersonFavoriteTarget) => void;
  onViewAll?: () => void;
  title?: string;
  style?: ViewStyle;
}

export interface SimilarMediaSectionProps {
  mediaType: 'movie' | 'tv';
  items: SimilarMediaItem[];
  onMediaPress: (id: number) => void;
  onMediaLongPress?: (item: SimilarMediaItem) => void;
  title: string;
  preferOriginalTitles?: boolean;
  style?: ViewStyle;
  /** Shows "See All" in the header. */
  onViewAll?: () => void;
}

export interface PhotosSectionProps {
  images: BackdropImage[];
  onPhotoPress: (index: number) => void;
  style?: ViewStyle;
  variant?: 'landscape' | 'portrait';
  onViewAll?: () => void;
  /**
   * How the header shows `onViewAll`: a round chevron button (default, as on person pages) or
   * "See All" text (as on the cast row of movie and TV pages).
   */
  viewAllStyle?: 'button' | 'text';
}

export interface VideosSectionProps {
  videos: Video[];
  onVideoPress: (video: Video) => void;
  style?: ViewStyle;
  /** Shows "See All" in the header, which opens every video sorted by type. */
  onViewAll?: () => void;
}

export interface ReviewsSectionProps {
  isLoading: boolean;
  isError: boolean;
  reviews: Review[];
  shouldLoad: boolean;
  onReviewPress: (review: Review) => void;
  onLayout?: () => void;
  style?: ViewStyle;
}

export interface RecommendationsSectionProps {
  mediaType: 'movie' | 'tv';
  items: SimilarMediaItem[];
  isLoading: boolean;
  isError: boolean;
  shouldLoad: boolean;
  onMediaPress: (id: number) => void;
  onMediaLongPress?: (item: SimilarMediaItem) => void;
  preferOriginalTitles?: boolean;
  onLayout?: () => void;
  style?: ViewStyle;
  /** Shows "See All" in the header once recommendations have loaded. */
  onViewAll?: () => void;
}

export interface CollectionSectionProps {
  collection: {
    id: number;
    name: string;
    poster_path: string | null;
    backdrop_path: string | null;
  };
  shouldLoad: boolean;
  onCollectionPress: (collectionId: number) => void;
  onLayout?: () => void;
  style?: ViewStyle;
}

export interface CrewSectionProps {
  crew: CrewMember[];
  onCrewPress: (personId: number) => void;
  onCrewLongPress?: (person: PersonFavoriteTarget) => void;
  style?: ViewStyle;
}

export interface RelatedEpisodesSectionProps {
  episodes: Episode[];
  currentEpisodeNumber: number;
  seasonNumber: number;
  tvId: number;
  watchedEpisodes: Record<string, boolean>;
  onEpisodePress: (episodeNumber: number) => void;
  style?: ViewStyle;
  /** Spoiler protection is on: hide unwatched episodes' stills and titles. */
  spoilerProtection?: boolean;
  /** The user revealed the current episode's page, so its card is shown too. */
  isCurrentRevealed?: boolean;
}

export type UpNextEpisode = NonNullable<TVShowDetails['next_episode_to_air']>;

export interface UpNextEpisodeSectionProps {
  episode: UpNextEpisode;
  onEpisodePress: (seasonNumber: number, episodeNumber: number) => void;
  style?: ViewStyle;
  /** Spoiler protection: blur the still and hide the title of this unwatched episode. */
  isSpoilerHidden?: boolean;
  onRevealSpoiler?: () => void;
}
