import type { ToastRef } from '@/src/components/ui/Toast';
import type { TFunction } from 'i18next';

/**
 * Shows `message` with an Undo button that runs `undo`. A failed undo says so. The toast is the
 * screen's, so a newer toast replaces it (and its Undo) and leaving the screen ends it.
 */
export function showUndoToast(
  toast: Pick<ToastRef, 'show'> | null | undefined,
  message: string,
  undo: () => Promise<unknown>,
  t: TFunction
): void {
  toast?.show(message, {
    action: {
      label: t('common.undo'),
      onPress: () => {
        undo().catch((error) => {
          console.error('[undoToast] Undo failed', error);
          toast?.show(t('common.undoFailed'));
        });
      },
    },
  });
}
