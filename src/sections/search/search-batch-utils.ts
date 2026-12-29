import { MediaPlayerItem, OperationProgress } from '../../types';
import { BatchCallbacks, SearchResultItem } from './search.types';
import type { EnqueueMode } from '../../types';
import type { MusicAssistantService } from '../../services/music-assistant-service';
import { queueItemsAfterCurrent, queueItemsAtEnd } from '../../utils/batch-operation-utils';
import { toMediaPlayerItem } from './search-utils';
import Store from '../../model/store';

export function getSelectedItems(results: SearchResultItem[], selectedIndices: Set<number>): MediaPlayerItem[] {
  return Array.from(selectedIndices)
    .sort((a, b) => a - b)
    .map((i) => toMediaPlayerItem(results[i]));
}

export async function executeBatchPlay(
  store: Store,
  musicAssistantService: MusicAssistantService,
  items: MediaPlayerItem[],
  firstSelectedItem: SearchResultItem,
  enqueue: EnqueueMode,
  radioMode: boolean,
  callbacks: BatchCallbacks,
): Promise<void> {
  if (radioMode) {
    await musicAssistantService.playMedia(store.activePlayer, firstSelectedItem.uri, enqueue, true);
    callbacks.onComplete();
    return;
  }
  await runBatch(
    (onProgress, shouldCancel) =>
      store.mediaControlService.queueAndPlay(store.activePlayer, items, enqueue === 'replace' ? 'replace' : 'play', onProgress, shouldCancel),
    { current: 0, total: items.length, label: 'Loading' },
    callbacks,
  );
}

export async function executeBatchQueue(
  store: Store,
  items: MediaPlayerItem[],
  playMode: 'add' | 'next' | 'replace_next',
  callbacks: BatchCallbacks,
): Promise<void> {
  const playMedia = (item: MediaPlayerItem, enqueue: EnqueueMode) => store.mediaControlService.playMedia(store.activePlayer, item, enqueue);
  await runBatch(
    (onProgress, shouldCancel) =>
      playMode === 'next'
        ? queueItemsAfterCurrent(items, playMedia, onProgress, shouldCancel)
        : // replace_next clears the queue, so only the first item uses it and the rest are added after it.
          queueItemsAtEnd(items, (item) => playMedia(item, item === items[0] ? playMode : 'add'), onProgress, shouldCancel),
    { current: 0, total: items.length, label: 'Queueing' },
    callbacks,
  );
}

async function runBatch(
  operation: (onProgress: (completed: number) => void, shouldCancel: () => boolean) => Promise<void>,
  initialProgress: OperationProgress,
  callbacks: BatchCallbacks,
): Promise<void> {
  callbacks.setProgress(initialProgress);
  try {
    await operation((completed) => callbacks.setProgress({ ...initialProgress, current: completed }), callbacks.shouldCancel);
    if (!callbacks.shouldCancel()) {
      callbacks.onComplete();
    }
  } finally {
    callbacks.setProgress(null);
  }
}
