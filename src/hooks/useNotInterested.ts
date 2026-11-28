import { READ_QUERY_CACHE_WINDOWS } from '@/src/config/readOptimization';
import { useAuth } from '@/src/context/auth';
import { notInterestedService } from '@/src/services/NotInterestedService';
import {
  buildNotInterestedKey,
  NOT_INTERESTED_MAX_ENTRIES,
  type NotInterestedEntry,
  type NotInterestedItems,
  type NotInterestedMediaType,
} from '@/src/types/notInterested';
import { QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

export const NOT_INTERESTED_QUERY_ROOT = 'notInterested';

export const getNotInterestedQueryKey = (userId?: string) =>
  [NOT_INTERESTED_QUERY_ROOT, userId] as const;

const EMPTY_ITEMS: NotInterestedItems = {};
const EMPTY_KEYS: ReadonlySet<string> = new Set();

/** Thrown when hiding one more title would pass {@link NOT_INTERESTED_MAX_ENTRIES}. */
export class NotInterestedLimitError extends Error {
  constructor() {
    super(`You can hide up to ${NOT_INTERESTED_MAX_ENTRIES} titles`);
    this.name = 'NotInterestedLimitError';
  }
}

const useSignedInUserId = () => {
  const { user } = useAuth();
  return user && !user.isAnonymous ? user.uid : undefined;
};

/**
 * The titles the user marked Not interested. Loaded once and kept in the persisted query cache,
 * so browse screens rarely wait on it; until it arrives they show everything.
 */
export const useNotInterested = () => {
  const userId = useSignedInUserId();

  const query = useQuery({
    queryKey: getNotInterestedQueryKey(userId),
    queryFn: () => notInterestedService.getNotInterested(userId!),
    enabled: !!userId,
    staleTime: READ_QUERY_CACHE_WINDOWS.preferencesStaleTimeMs,
    gcTime: READ_QUERY_CACHE_WINDOWS.preferencesGcTimeMs,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const items = (userId && query.data) || EMPTY_ITEMS;
  // Rebuilt only when the hidden list changes, so filters check a title in constant time.
  const hiddenKeys = useMemo<ReadonlySet<string>>(
    () => (items === EMPTY_ITEMS ? EMPTY_KEYS : new Set(Object.keys(items))),
    [items]
  );

  const isHidden = useCallback(
    (mediaType: NotInterestedMediaType, mediaId: number) =>
      hiddenKeys.has(buildNotInterestedKey(mediaType, mediaId)),
    [hiddenKeys]
  );

  return {
    items,
    hiddenKeys,
    isHidden,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
};

type MutationContext = { previousItems?: NotInterestedItems; userId: string };

const rollBack = (queryClient: QueryClient, context: MutationContext | undefined) => {
  if (!context) return;
  queryClient.setQueryData(
    getNotInterestedQueryKey(context.userId),
    context.previousItems ?? EMPTY_ITEMS
  );
};

/**
 * A change made before the list first loaded cancels that load and leaves the cache holding only
 * the changed title, so load the whole list once the save settles.
 */
const reloadIfNeverLoaded = (queryClient: QueryClient, context: MutationContext | undefined) => {
  if (!context || context.previousItems !== undefined) return;
  void queryClient.invalidateQueries({ queryKey: getNotInterestedQueryKey(context.userId) });
};

/**
 * Updates the cached list straight away and rolls back if the save fails. A successful save
 * leaves the cache as is: each write touches only its own title, so a refetch would add a read
 * without changing anything.
 */
export const useHideTitle = () => {
  const queryClient = useQueryClient();
  const userId = useSignedInUserId();

  return useMutation<void, Error, Omit<NotInterestedEntry, 'hiddenAt'>, MutationContext>({
    mutationKey: ['hideTitle'],
    mutationFn: (entry) => notInterestedService.hide({ ...entry, hiddenAt: Date.now() }),
    onMutate: async (entry) => {
      if (!userId) {
        throw new Error('Please sign in to continue');
      }

      const queryKey = getNotInterestedQueryKey(userId);
      await queryClient.cancelQueries({ queryKey });
      const previousItems = queryClient.getQueryData<NotInterestedItems>(queryKey);
      const current = previousItems ?? EMPTY_ITEMS;
      const key = buildNotInterestedKey(entry.media_type, entry.id);

      if (!current[key] && Object.keys(current).length >= NOT_INTERESTED_MAX_ENTRIES) {
        throw new NotInterestedLimitError();
      }

      queryClient.setQueryData<NotInterestedItems>(queryKey, {
        ...current,
        [key]: { ...entry, hiddenAt: Date.now() },
      });

      return { previousItems, userId };
    },
    onError: (_error, _entry, context) => rollBack(queryClient, context),
    onSettled: (_data, _error, _entry, context) => reloadIfNeverLoaded(queryClient, context),
  });
};

export const useUnhideTitle = () => {
  const queryClient = useQueryClient();
  const userId = useSignedInUserId();

  return useMutation<
    void,
    Error,
    { mediaType: NotInterestedMediaType; mediaId: number },
    MutationContext
  >({
    mutationKey: ['unhideTitle'],
    mutationFn: ({ mediaType, mediaId }) => notInterestedService.unhide(mediaType, mediaId),
    onMutate: async ({ mediaType, mediaId }) => {
      if (!userId) {
        throw new Error('Please sign in to continue');
      }

      const queryKey = getNotInterestedQueryKey(userId);
      await queryClient.cancelQueries({ queryKey });
      const previousItems = queryClient.getQueryData<NotInterestedItems>(queryKey);
      const key = buildNotInterestedKey(mediaType, mediaId);

      if (previousItems?.[key]) {
        const { [key]: _removed, ...rest } = previousItems;
        queryClient.setQueryData<NotInterestedItems>(queryKey, rest);
      }

      return { previousItems, userId };
    },
    onError: (_error, _variables, context) => rollBack(queryClient, context),
    onSettled: (_data, _error, _variables, context) => reloadIfNeverLoaded(queryClient, context),
  });
};
