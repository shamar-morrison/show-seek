import { showUndoToast } from '@/src/utils/undoToast';

const t = ((key: string) => key) as never;

describe('showUndoToast', () => {
  it('shows the message with an Undo button that runs the undo', async () => {
    const show = jest.fn();
    const undo = jest.fn().mockResolvedValue(undefined);

    showUndoToast({ show }, 'Marked as unwatched', undo, t);

    const [message, options] = show.mock.calls[0];
    expect(message).toBe('Marked as unwatched');
    expect(options.action.label).toBe('common.undo');
    options.action.onPress();
    await Promise.resolve();
    expect(undo).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledTimes(1);
  });

  it('says so when the undo fails', async () => {
    const show = jest.fn();
    jest.spyOn(console, 'error').mockImplementation(() => {});

    showUndoToast({ show }, 'Marked as unwatched', () => Promise.reject(new Error('offline')), t);
    show.mock.calls[0][1].action.onPress();
    await new Promise((resolve) => setImmediate(resolve));

    expect(show).toHaveBeenLastCalledWith('common.undoFailed');
  });
});
