import type { ReactiveController, ReactiveControllerHost } from 'lit';
import type Store from '../../model/store';
import type { MediaPlayer } from '../../model/media-player';
import type { MediaPlayerItem, OperationProgress } from '../../types';
import { MASS_QUEUE_NOT_INSTALLED } from '../../types';
import type { QueueFetchResult, QueueHost } from './queue.types';
import { clearSelection } from '../../utils/selection-utils';
import {
  fetchQueueData,
  getDisplayItems,
  getQueueTitle,
  getSelectedQueueIndex,
  MASS_QUEUE_INSTALL_MESSAGE,
  QUEUE_DEBOUNCE_MS,
  queueNotManagedByMusicAssistant,
  shouldShowConfigMessage,
} from './queue-section-utils';

export class QueueController implements ReactiveController {
  activePlayer!: MediaPlayer;
  selectMode = false;
  searchExpanded = false;
  searchHighlightIndex = -1;
  searchMatchIndices: number[] = [];
  showOnlyMatches = false;
  shownIndices: number[] = [];
  selectedIndices = new Set<number>();
  queueItems: MediaPlayerItem[] = [];
  loading = true;
  operationProgress: OperationProgress | null = null;
  cancelOperation = false;
  errorMessage: string | null = null;
  currentQueueItemId: string | null = null;
  playMenuItemIndex: number | null = null;
  lastQueueHash = '';
  private fetchDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private fetchGeneration = 0;
  private fetchInFlight: Promise<boolean> | null = null;
  private fetchPendingForce: boolean | null = null;
  private lastActivePlayerId: string | null = null;
  private lastStoreRef: Store | null = null;

  constructor(
    private host: QueueHost,
    private getStore: () => Store,
  ) {
    host.addController(this);
  }

  get store(): Store {
    return this.getStore();
  }

  requestUpdate(): void {
    this.host.requestUpdate();
  }

  dispatchEvent(event: Event): boolean {
    return this.host.dispatchEvent(event);
  }

  // While a drag-and-drop move runs, the list shows the optimistic order
  // (see moveItemToPosition) and server fetches must not clobber it.
  queueUpdatesPaused = false;
  // While set, rows do not scroll themselves into view when they become
  // the selected one, so a drag never moves the list.
  suppressRowScroll = false;
  private suppressScrollTimer: ReturnType<typeof setTimeout> | null = null;
  // Selected index override for the optimistic order: the current item's
  // index shifts when the moved item is reordered around it, and the
  // store position has not caught up yet.
  optimisticSelectedIndex: number | null = null;

  async scrollToCurrentlyPlaying(): Promise<void> {
    await (this.host as ReactiveControllerHost).updateComplete;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    // Go through the queue list: in a virtualized (large) queue the
    // current row may not be in the DOM to scroll into view directly.
    const displayIndex = this.showOnlyMatches ? this.shownIndices.indexOf(this.selectedQueueIndex) : this.selectedQueueIndex;
    const list = this.host.shadowRoot?.querySelector('sonos-queue-list') as { scrollToItem(index: number): void } | null;
    if (displayIndex >= 0) {
      list?.scrollToItem(displayIndex);
    }
  }

  // Returns false only when the queue read itself failed, so callers
  // that must not re-enable editing on a stale order can retry. A fetch
  // skipped while paused, or superseded by a newer one, is not a
  // failure: the reconciliation fetch owns applying the server order.
  async fetchQueue(forceRefresh = false): Promise<boolean> {
    if (this.queueUpdatesPaused && !forceRefresh) {
      return true;
    }
    // Coalesce overlapping fetches: a second read starting while the
    // first is still paging could land a truncated fallback result in
    // between (500 items, then a jump to the full count). The displayed
    // queue stays untouched until a complete read finishes, then swaps
    // atomically; a fetch requested meanwhile runs once more after.
    if (this.fetchInFlight) {
      this.fetchPendingForce = (this.fetchPendingForce ?? false) || forceRefresh;
      return this.fetchInFlight;
    }
    const run = (async (): Promise<boolean> => {
      let result = await this.fetchQueueOnce(forceRefresh);
      while (this.fetchPendingForce !== null) {
        const pendingForce = this.fetchPendingForce;
        this.fetchPendingForce = null;
        result = await this.fetchQueueOnce(pendingForce);
      }
      return result;
    })();
    this.fetchInFlight = run;
    try {
      return await run;
    } finally {
      if (this.fetchInFlight === run) {
        this.fetchInFlight = null;
      }
    }
  }

  private async fetchQueueOnce(forceRefresh: boolean): Promise<boolean> {
    const generation = ++this.fetchGeneration;
    let success = true;
    try {
      const result = await fetchQueueData(this.store, this.store.activePlayer, forceRefresh, this.lastQueueHash);
      // A fetch that started before a move paused queue updates (or before
      // a newer fetch) must not replace the optimistic/reconciled order.
      if (generation !== this.fetchGeneration || (this.queueUpdatesPaused && !forceRefresh)) {
        return true;
      }
      this.applyFetchResult(result);
    } catch (error) {
      if (generation !== this.fetchGeneration) {
        return true;
      }
      success = false;
      this.handleFetchError(error as Error);
    }
    if (generation !== this.fetchGeneration) {
      return true;
    }
    if (this.loading) {
      this.loading = false;
    }
    this.host.requestUpdate();
    return success;
  }

  exitSelectMode(): void {
    this.selectMode = false;
    this.selectedIndices = clearSelection();
    this.playMenuItemIndex = null;
    this.host.requestUpdate();
  }

  get queueTitle(): string {
    return getQueueTitle(this.store, this.activePlayer);
  }

  get selectedQueueIndex(): number {
    if (this.optimisticSelectedIndex !== null) {
      return this.optimisticSelectedIndex;
    }
    return getSelectedQueueIndex(this.activePlayer, this.currentQueueItemId, this.queueItems);
  }

  beginScrollSuppression(): void {
    if (this.suppressScrollTimer !== null) {
      clearTimeout(this.suppressScrollTimer);
      this.suppressScrollTimer = null;
    }
    this.suppressRowScroll = true;
  }

  // After a drag-and-drop move, the rows have rendered the reconciled
  // order; only then may the optimistic override go away. Scroll
  // suppression outlives the move by a grace period: the selected index
  // can still correct itself after settling — the override goes away
  // and a late state update lands — and that correction must not scroll
  // the list to the playing song. The list stays exactly where the user
  // left it after a drag.
  async settleOptimisticMove(): Promise<void> {
    await (this.host as ReactiveControllerHost).updateComplete;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    this.optimisticSelectedIndex = null;
    this.queueUpdatesPaused = false;
    this.beginScrollSuppression();
    this.suppressScrollTimer = setTimeout(() => {
      this.suppressScrollTimer = null;
      this.suppressRowScroll = false;
      this.requestUpdate();
    }, 2000);
    this.requestUpdate();
  }

  get displayItems(): MediaPlayerItem[] {
    return getDisplayItems(this.showOnlyMatches, this.shownIndices, this.queueItems);
  }

  get showConfigMessage(): boolean {
    return shouldShowConfigMessage(this.store, this.activePlayer);
  }

  get showQueueMessage(): boolean {
    return queueNotManagedByMusicAssistant(this.store, this.activePlayer);
  }

  get hasError(): boolean {
    return this.showConfigMessage || this.showQueueMessage || !!this.errorMessage;
  }

  hostUpdate(): void {
    const store = this.getStore();
    if (!store || store === this.lastStoreRef) {
      return;
    }
    this.lastStoreRef = store;
    this.activePlayer = store.activePlayer;

    const playerChanged = store.activePlayer.id !== this.lastActivePlayerId;
    if (playerChanged) {
      this.lastActivePlayerId = store.activePlayer.id;
      this.lastQueueHash = '';
      this.loading = true;
      void this.fetchQueue();
      return;
    }
    if (this.fetchDebounceTimer) {
      clearTimeout(this.fetchDebounceTimer);
    }
    this.fetchDebounceTimer = setTimeout(() => void this.fetchQueue(), QUEUE_DEBOUNCE_MS);
  }

  hostDisconnected(): void {
    this.fetchGeneration++;
    if (this.fetchDebounceTimer) {
      clearTimeout(this.fetchDebounceTimer);
      this.fetchDebounceTimer = null;
    }
  }

  private applyFetchResult(result: QueueFetchResult): void {
    if (result.queueHash !== undefined) {
      this.lastQueueHash = result.queueHash;
    }
    if (result.queueItems !== undefined) {
      this.queueItems = result.queueItems;
    }
    if (result.currentQueueItemId !== undefined) {
      this.currentQueueItemId = result.currentQueueItemId;
    }
    if (result.clearError && this.errorMessage !== null) {
      this.errorMessage = null;
    }
  }

  private handleFetchError(error: Error): void {
    if (error.message === MASS_QUEUE_NOT_INSTALLED) {
      this.errorMessage = MASS_QUEUE_INSTALL_MESSAGE;
      this.queueItems = [];
    } else {
      console.warn('Error getting queue', error);
    }
  }
}
