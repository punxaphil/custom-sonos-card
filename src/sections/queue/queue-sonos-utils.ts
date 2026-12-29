import type Store from '../../model/store';
import type { MediaPlayer } from '../../model/media-player';
import type { MediaPlayerItem, OperationProgress } from '../../types';

export async function queueAfterCurrent(
  store: Store,
  activePlayer: MediaPlayer,
  queueItems: MediaPlayerItem[],
  index: number,
  setProgress: (p: OperationProgress | null) => void,
  _shouldCancel: () => boolean,
  onDone: () => Promise<void>,
) {
  const item = queueItems[index];
  if (!item?.media_content_id) {
    return;
  }
  const queuePosition = activePlayer.attributes.queue_position;
  const currentIndex = queuePosition ? queuePosition - 1 : -1;
  setProgress({ current: 0, total: 1, label: 'Moving' });
  try {
    await store.mediaControlService.moveQueueItemAfterCurrent(activePlayer, item, index, currentIndex);
    await onDone();
  } finally {
    setProgress(null);
  }
}

export async function queueSelectedAfterCurrent(
  store: Store,
  activePlayer: MediaPlayer,
  queueItems: MediaPlayerItem[],
  selectedIndices: Set<number>,
  setProgress: (p: OperationProgress | null) => void,
  shouldCancel: () => boolean,
  onDone: () => Promise<void>,
) {
  const queuePosition = activePlayer.attributes.queue_position;
  const currentIndex = queuePosition ? queuePosition - 1 : -1;
  const indices = Array.from(selectedIndices)
    .filter((i) => i !== currentIndex)
    .sort((a, b) => a - b);
  if (indices.length === 0) {
    return;
  }
  const total = indices.length;
  setProgress({ current: 0, total, label: 'Moving' });
  try {
    await store.mediaControlService.moveQueueItemsAfterCurrent(
      activePlayer,
      queueItems,
      indices,
      currentIndex,
      (completed) => setProgress({ current: completed, total, label: 'Moving' }),
      shouldCancel,
    );
  } finally {
    try {
      await onDone();
    } finally {
      setProgress(null);
    }
  }
}

export async function playSelected(
  store: Store,
  activePlayer: MediaPlayer,
  queueItems: MediaPlayerItem[],
  selectedIndices: Set<number>,
  setProgress: (p: OperationProgress | null) => void,
  shouldCancel: () => boolean,
  onDone: () => Promise<void>,
) {
  const indices = Array.from(selectedIndices).sort((a, b) => a - b);
  if (indices.length === 0) {
    return;
  }
  const items = indices.map((i) => queueItems[i]).filter((item) => item?.media_content_id);
  if (items.length === 0) {
    return;
  }
  const total = items.length;
  setProgress({ current: 0, total, label: 'Loading' });
  try {
    await store.mediaControlService.queueAndPlay(
      activePlayer,
      items,
      'replace',
      (completed) => setProgress({ current: completed, total, label: 'Loading' }),
      shouldCancel,
    );
  } finally {
    try {
      await onDone();
    } finally {
      setProgress(null);
    }
  }
}

export async function deleteSelected(
  store: Store,
  activePlayer: MediaPlayer,
  queueItems: MediaPlayerItem[],
  selectedIndices: Set<number>,
  setProgress: (p: OperationProgress | null) => void,
  shouldCancel: () => boolean,
  onDone: () => Promise<void>,
) {
  if (selectedIndices.size === queueItems.length) {
    setProgress({ current: 0, total: 1, label: 'Deleting' });
    try {
      await store.hassService.clearQueue(activePlayer);
    } finally {
      try {
        await onDone();
      } finally {
        setProgress(null);
      }
    }
    return;
  }
  // Sonos items have no queue item id, so removal is by position and
  // every removal shifts the positions after it. Delete sequentially
  // from the highest index down: positions below the one just removed
  // never move, so each remaining index still points at its item even
  // when an earlier removal fails. Parallel removal by position can
  // delete the wrong items once the first removal lands.
  const indices = [...selectedIndices].sort((a, b) => b - a);
  const total = indices.length;
  setProgress({ current: 0, total, label: 'Deleting' });
  try {
    let deleted = 0;
    let consecutiveFailures = 0;
    for (const index of indices) {
      if (shouldCancel()) {
        break;
      }
      try {
        await store.hassService.removeFromQueue(activePlayer, index);
        deleted++;
        consecutiveFailures = 0;
        setProgress({ current: deleted, total, label: 'Deleting' });
      } catch (e) {
        console.error(`Failed to delete queue item at index ${index}`, e);
        // An unreachable player fails every request; don't keep the
        // progress overlay open through one failure per selected item.
        if (++consecutiveFailures >= 5) {
          console.error('Too many consecutive deletions failed, aborting');
          break;
        }
      }
    }
  } finally {
    try {
      await onDone();
    } finally {
      setProgress(null);
    }
  }
}
