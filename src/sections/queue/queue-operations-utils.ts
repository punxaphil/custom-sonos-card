import type { EnqueueMode, PlayMenuAction } from '../../types';
import { delay } from '../../utils/utils';
import { getParallelBatch, recalculateIndicesAfterDeletion } from '../../utils/batch-operation-utils';
import type { QueueController } from './queue-controller';
import { applyMoveToPositionToModel } from './queue-move-utils';

const QUEUE_REFRESH_DELAY_MS = 500;

function resetOperationState(ctrl: QueueController): void {
  ctrl.operationProgress = null;
  ctrl.cancelOperation = false;
  ctrl.requestUpdate();
}

async function refreshAfterOperation(ctrl: QueueController, scrollToPlaying = false): Promise<void> {
  ctrl.exitSelectMode();
  await delay(QUEUE_REFRESH_DELAY_MS);
  // Controls stay disabled until an authoritative refresh succeeds:
  // re-enabling on the optimistic order after a failed or partial move
  // would let the next edit act on wrong indices. The cap keeps a dead
  // connection from bricking the card until reload.
  for (let attempt = 0; attempt < 10; attempt++) {
    if (await ctrl.fetchQueue(true)) {
      break;
    }
    await delay(1000);
  }
  if (scrollToPlaying) {
    await ctrl.scrollToCurrentlyPlaying();
  }
}

async function runBatchOperation(
  ctrl: QueueController,
  operation: (onProgress: (completed: number) => void, shouldCancel: () => boolean) => Promise<void>,
  options: { scrollToPlaying?: boolean } = {},
): Promise<void> {
  ctrl.cancelOperation = false;
  try {
    await operation(
      (completed) => {
        ctrl.operationProgress = { ...ctrl.operationProgress!, current: completed };
        ctrl.requestUpdate();
      },
      () => ctrl.cancelOperation,
    );
  } finally {
    // Refresh even after cancellation or failure: a partial batch can have
    // changed queue indices, and controls must stay disabled until the
    // displayed order matches the server again.
    try {
      await refreshAfterOperation(ctrl, options.scrollToPlaying);
    } finally {
      resetOperationState(ctrl);
    }
  }
}

function getSelectedIndicesExcludingCurrent(ctrl: QueueController): number[] {
  const currentIndex = ctrl.selectedQueueIndex;
  return Array.from(ctrl.selectedIndices)
    .filter((index) => index !== currentIndex)
    .sort((a, b) => a - b);
}

export async function queueSelectedAfterCurrent(ctrl: QueueController): Promise<void> {
  if (ctrl.operationProgress !== null) {
    return;
  }
  const selectedIndices = getSelectedIndicesExcludingCurrent(ctrl);
  if (selectedIndices.length === 0) {
    return;
  }
  ctrl.operationProgress = { current: 0, total: selectedIndices.length, label: 'Moving' };
  ctrl.requestUpdate();
  await runBatchOperation(
    ctrl,
    (onProgress, shouldCancel) =>
      ctrl.store.mediaControlService.moveQueueItemsAfterCurrent(
        ctrl.activePlayer,
        ctrl.queueItems,
        selectedIndices,
        ctrl.selectedQueueIndex,
        onProgress,
        shouldCancel,
      ),
    { scrollToPlaying: true },
  );
}

export async function queueSelectedAtEnd(ctrl: QueueController): Promise<void> {
  if (ctrl.operationProgress !== null) {
    return;
  }
  const selectedIndices = getSelectedIndicesExcludingCurrent(ctrl);
  if (selectedIndices.length === 0) {
    return;
  }
  ctrl.operationProgress = { current: 0, total: selectedIndices.length, label: 'Moving' };
  ctrl.requestUpdate();
  await runBatchOperation(ctrl, (onProgress, shouldCancel) =>
    ctrl.store.mediaControlService.moveQueueItemsToEnd(ctrl.activePlayer, ctrl.queueItems, selectedIndices, onProgress, shouldCancel),
  );
}

export async function playSelected(ctrl: QueueController): Promise<void> {
  if (ctrl.operationProgress !== null) {
    return;
  }
  const selectedIndices = Array.from(ctrl.selectedIndices).sort((a, b) => a - b);
  if (selectedIndices.length === 0) {
    return;
  }
  const items = selectedIndices.map((index) => ctrl.queueItems[index]).filter((item) => item?.media_content_id);
  if (items.length === 0) {
    return;
  }
  ctrl.operationProgress = { current: 0, total: items.length, label: 'Loading' };
  ctrl.requestUpdate();
  await runBatchOperation(
    ctrl,
    (onProgress, shouldCancel) => ctrl.store.mediaControlService.queueAndPlay(ctrl.activePlayer, items, 'replace', onProgress, shouldCancel),
    { scrollToPlaying: true },
  );
}

export async function handleItemPlayAction(ctrl: QueueController, itemIndex: number, action: PlayMenuAction): Promise<void> {
  if (ctrl.operationProgress !== null) {
    return;
  }
  const item = ctrl.queueItems[itemIndex];
  if (!item?.media_content_id) {
    return;
  }
  if (action.enqueue === 'replace_next' || action.radioMode) {
    await ctrl.store.hassService.musicAssistantService.playMedia(ctrl.activePlayer, item.media_content_id, action.enqueue as EnqueueMode, action.radioMode);
    return;
  }
  if (action.enqueue === 'play') {
    await ctrl.store.mediaControlService.playQueue(ctrl.activePlayer, itemIndex, item.queueItemId);
    return;
  }
  if (action.enqueue === 'next') {
    ctrl.cancelOperation = false;
    ctrl.operationProgress = { current: 0, total: 1, label: 'Moving' };
    ctrl.requestUpdate();
    try {
      await ctrl.store.mediaControlService.moveQueueItemAfterCurrent(ctrl.activePlayer, item, itemIndex, ctrl.selectedQueueIndex);
    } finally {
      try {
        await refreshAfterOperation(ctrl, true);
      } finally {
        resetOperationState(ctrl);
      }
    }
    return;
  }
  await ctrl.store.mediaControlService.playMedia(ctrl.activePlayer, item, action.enqueue as 'add' | 'replace');
}

export async function queueItemAfterCurrent(ctrl: QueueController, index: number): Promise<void> {
  if (ctrl.operationProgress !== null) {
    return;
  }
  const item = ctrl.queueItems[index];
  if (!item) {
    return;
  }
  ctrl.cancelOperation = false;
  ctrl.operationProgress = { current: 0, total: 1, label: 'Moving' };
  ctrl.requestUpdate();
  try {
    await ctrl.store.mediaControlService.moveQueueItemAfterCurrent(ctrl.activePlayer, item, index, ctrl.selectedQueueIndex);
  } finally {
    try {
      await refreshAfterOperation(ctrl, true);
    } finally {
      resetOperationState(ctrl);
    }
  }
}

export async function moveItemToPosition(ctrl: QueueController, fromIndex: number, toIndex: number): Promise<void> {
  if (ctrl.operationProgress !== null) {
    return;
  }
  ctrl.cancelOperation = false;
  // Optimistic update: the moved item appears at the drop position at
  // once, instead of only after the move has run and the queue has been
  // read back. The service gets the pre-move items and indices, since the
  // optimistic order no longer matches them. The server result replaces
  // the optimistic order when the move settles, so a failed or partial
  // move never leaves a wrong order behind.
  const itemsBeforeMove = ctrl.queueItems;
  const currentIndex = ctrl.selectedQueueIndex;
  const currentItem = itemsBeforeMove[currentIndex];
  ctrl.queueItems = applyMoveToPositionToModel(itemsBeforeMove, fromIndex, toIndex, currentIndex);
  // The reconcile fetch compares the server order against this hash, so it
  // must describe the optimistic order: otherwise a failed move whose
  // server order matches the pre-move order would never revert.
  ctrl.lastQueueHash = ctrl.queueItems.map((item) => item.title).join('|');
  ctrl.optimisticSelectedIndex = currentItem ? ctrl.queueItems.indexOf(currentItem) : null;
  ctrl.queueUpdatesPaused = true;
  ctrl.beginScrollSuppression();
  ctrl.operationProgress = { current: 0, total: 1, label: 'Moving' };
  ctrl.requestUpdate();
  try {
    await ctrl.store.mediaControlService.moveQueueItemToPosition(
      ctrl.activePlayer,
      itemsBeforeMove,
      fromIndex,
      toIndex,
      currentIndex,
      () => ctrl.cancelOperation,
    );
  } catch (e) {
    console.warn('Error moving queue item', e);
  } finally {
    // Keep controls disabled and updates paused through reconciliation and
    // settling, so a second drag cannot start with stale indices and then
    // have its state cleared by this move. No scrolling after a drag: the
    // list stays exactly where the user left it.
    try {
      await refreshAfterOperation(ctrl, false);
      await ctrl.settleOptimisticMove();
    } finally {
      resetOperationState(ctrl);
    }
  }
}

export async function deleteItem(ctrl: QueueController, index: number): Promise<void> {
  if (ctrl.operationProgress !== null) {
    return;
  }
  const item = ctrl.queueItems[index];
  if (!item) {
    return;
  }
  ctrl.cancelOperation = false;
  ctrl.operationProgress = { current: 0, total: 1, label: 'Deleting' };
  ctrl.requestUpdate();
  try {
    await ctrl.store.mediaControlService.deleteQueueItem(ctrl.activePlayer, index, item.queueItemId);
  } finally {
    try {
      await refreshAfterOperation(ctrl);
    } finally {
      resetOperationState(ctrl);
    }
  }
}

export async function clearQueue(ctrl: QueueController): Promise<void> {
  if (ctrl.operationProgress !== null) {
    return;
  }
  ctrl.cancelOperation = false;
  ctrl.operationProgress = { current: 0, total: 1, label: 'Deleting' };
  ctrl.requestUpdate();
  try {
    await ctrl.store.hassService.clearQueue(ctrl.activePlayer);
  } finally {
    try {
      await refreshAfterOperation(ctrl);
    } finally {
      resetOperationState(ctrl);
    }
  }
}

export async function deleteSelected(ctrl: QueueController): Promise<void> {
  if (ctrl.operationProgress !== null) {
    return;
  }
  if (ctrl.selectedIndices.size === ctrl.queueItems.length) {
    await clearQueue(ctrl);
    return;
  }
  const remaining = [...ctrl.selectedIndices].sort((a, b) => a - b);
  ctrl.operationProgress = { current: 0, total: remaining.length, label: 'Deleting' };
  ctrl.cancelOperation = false;
  ctrl.requestUpdate();
  try {
    await deleteBatch(ctrl, remaining);
  } finally {
    try {
      await refreshAfterOperation(ctrl);
    } finally {
      resetOperationState(ctrl);
    }
  }
}

async function deleteBatch(ctrl: QueueController, remaining: number[]): Promise<void> {
  const total = remaining.length;
  let deleted = 0;
  let indices = remaining;
  // Resolve ids up front: indices shift after each batch, but ctrl.queueItems may still hold the old order.
  let queueItemIds = remaining.map((index) => ctrl.queueItems[index]?.queueItemId);
  while (indices.length > 0 && !ctrl.cancelOperation) {
    const batch = getParallelBatch(indices);
    const results = await Promise.allSettled(batch.map((index, i) => ctrl.store.hassService.removeFromQueue(ctrl.activePlayer, index, queueItemIds[i])));
    const succeededIndices = batch.filter((_, i) => results[i].status === 'fulfilled');
    deleted += succeededIndices.length;
    ctrl.operationProgress = { current: deleted, total, label: 'Deleting' };
    ctrl.requestUpdate();
    if (succeededIndices.length === 0) {
      break;
    }
    indices = recalculateIndicesAfterDeletion(indices, succeededIndices);
    queueItemIds = queueItemIds.filter((_, i) => results[i]?.status !== 'fulfilled');
  }
}
