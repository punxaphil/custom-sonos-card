import { html, LitElement, PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import Store from '../../model/store';
import { listStyle, MEDIA_ITEM_SELECTED } from '../../constants';
import { customEvent, delay } from '../../utils/utils';
import '../../components/operation-overlay';
import './queue-header';
import './queue-list';
import type { MediaPlayerItem, OperationProgress } from '../../types';
import type { QueueHeaderAction, QueueListAction, QueueSearchAction } from './queue.types';
import type { QueueList } from './queue-list';
import { clearSelection, invertSelection, updateSelection } from '../../utils/selection-utils';
import { queueStyles } from './styles';
import { queueAfterCurrent, queueSelectedAfterCurrent, playSelected, deleteSelected } from './queue-sonos-utils';
import { applyMoveToPositionToModel } from './queue-move-utils';

export class QueueSonos extends LitElement {
  @property() store!: Store;
  @state() selectMode = false;
  @state() private searchExpanded = false;
  @state() private searchHighlightIndex = -1;
  @state() private showOnlyMatches = false;
  @state() private shownIndices: number[] = [];
  @state() private selectedIndices = new Set<number>();
  @state() private queueItems: MediaPlayerItem[] = [];
  @state() private loading = true;
  @state() private operationProgress: OperationProgress | null = null;
  @state() private cancelOperation = false;
  private lastQueueHash = '';
  private fetchGeneration = 0;
  // While a drag-and-drop move runs, Sonos pushes state updates that would
  // otherwise re-render the list with intermediate queue orders, making the
  // rows jump around. Queue updates stay paused until the move has finished
  // and the queue has settled, so the list updates once to the final order.
  private queueUpdatesPaused = false;
  // While set, rows do not scroll themselves into view when they become
  // the selected one, so a drag never moves the list.
  private suppressRowScroll = false;
  private suppressScrollTimer: ReturnType<typeof setTimeout> | null = null;
  // Selected index override for the optimistic order: the current item's
  // index shifts when the moved item is reordered around it, and the
  // store position has not caught up yet.
  private optimisticSelectedIndex: number | null = null;

  private get queueTitle(): string {
    if (this.store.config.queue?.title) {
      return this.store.config.queue.title;
    }
    const playlist = this.store.activePlayer.attributes.media_playlist ?? 'Play Queue';
    return this.store.activePlayer.attributes.media_channel ? `${playlist} (not active)` : playlist;
  }

  private get selectedQueueIndex(): number {
    const pos = this.store.activePlayer.attributes?.queue_position;
    return pos ? pos - 1 : -1;
  }

  private get displayItems(): MediaPlayerItem[] {
    return this.showOnlyMatches ? this.shownIndices.map((i) => this.queueItems[i]) : this.queueItems;
  }

  protected willUpdate(changed: PropertyValues): void {
    if (changed.has('store')) {
      this.fetchQueue();
    }
  }

  // Returns false only when the queue read itself failed, so callers
  // that must not re-enable editing on a stale order can retry. A fetch
  // skipped while paused, or superseded by a newer one, is not a
  // failure: the reconciliation fetch owns applying the server order.
  private async fetchQueue(forceApply = false): Promise<boolean> {
    if (this.queueUpdatesPaused && !forceApply) {
      return true;
    }
    const generation = ++this.fetchGeneration;
    try {
      const queue = await this.store.hassService.getQueue(this.store.activePlayer);
      // Discard fetches that started before a move paused updates, and any
      // fetch superseded by a newer one. Reconciliation fetches apply the
      // server order unconditionally: identical titles must not make a
      // different order look unchanged.
      if (generation !== this.fetchGeneration || (this.queueUpdatesPaused && !forceApply)) {
        return true;
      }
      this.lastQueueHash = queue.map((item) => item.title).join('|');
      if (forceApply || this.lastQueueHash !== this.queueItems.map((item) => item.title).join('|')) {
        this.queueItems = queue;
      }
      return true;
    } catch (e) {
      if (generation !== this.fetchGeneration) {
        return true;
      }
      console.warn('Error getting queue', e);
      return false;
    } finally {
      if (generation === this.fetchGeneration) {
        this.loading = false;
      }
    }
  }

  // After a move, controls stay disabled until an authoritative refresh
  // succeeds: re-enabling on the optimistic order after a failed or
  // partial move would let the next edit act on wrong indices. The cap
  // keeps a dead connection from bricking the card until reload.
  private async fetchQueueWithRetry(): Promise<void> {
    for (let attempt = 0; attempt < 10; attempt++) {
      if (await this.fetchQueue(true)) {
        return;
      }
      await delay(1000);
    }
  }

  render() {
    const hasSelection = this.selectedIndices.size > 0;
    const operationRunning = this.operationProgress !== null;
    const shownIndices = this.showOnlyMatches ? this.shownIndices : [];
    return html`
      <div class="queue-container" @keydown=${this.onKeyDown} tabindex="-1">
        <sonos-operation-overlay
          .progress=${this.operationProgress}
          .hass=${this.store.hass}
          @cancel-operation=${() => (this.cancelOperation = true)}
        ></sonos-operation-overlay>
        <sonos-queue-header
          .queueTitle=${this.queueTitle}
          .itemCount=${this.queueItems.length}
          .items=${this.queueItems}
          .selectMode=${this.selectMode}
          .hasSelection=${hasSelection}
          .operationRunning=${operationRunning}
          .store=${this.store}
          @queue-search-action=${this.onSearchAction}
          @queue-header-action=${this.onHeaderAction}
        ></sonos-queue-header>
        <sonos-queue-list
          .loading=${this.loading}
          .searchExpanded=${this.searchExpanded}
          .selectedIndex=${this.optimisticSelectedIndex ?? this.selectedQueueIndex}
          .searchHighlightIndex=${this.searchHighlightIndex}
          .selectMode=${this.selectMode}
          .operationRunning=${operationRunning}
          .suppressScrollToSelected=${this.suppressRowScroll}
          .showQueueButton=${!this.selectMode}
          .store=${this.store}
          .displayItems=${this.displayItems}
          .shownIndices=${shownIndices}
          .selectedIndices=${this.selectedIndices}
          @queue-list-action=${this.onListAction}
        ></sonos-queue-list>
      </div>
    `;
  }

  private onSearchAction = (e: CustomEvent<QueueSearchAction>) => {
    const a = e.detail;
    if (a.type === 'match') {
      this.searchHighlightIndex = a.payload.index;
    } else if (a.type === 'select-all') {
      if (this.operationProgress !== null) {
        return;
      }
      this.selectedIndices = new Set([...this.selectedIndices, ...a.payload.indices]);
    } else if (a.type === 'expanded') {
      this.searchExpanded = a.payload.expanded;
    } else if (a.type === 'show-only') {
      this.showOnlyMatches = a.payload.showOnlyMatches;
      this.shownIndices = a.payload.shownIndices;
    }
  };

  private onHeaderAction = (e: CustomEvent<QueueHeaderAction>) => {
    if (this.operationProgress !== null) {
      return;
    }
    const handlers: Record<string, () => void | Promise<void>> = {
      'toggle-select-mode': this.toggleSelectMode,
      'invert-selection': this.invertSelection,
      'play-selected': this.handlePlaySelected,
      'queue-selected-after-current': this.handleQueueAfterCurrent,
      'delete-selected': this.handleDeleteSelected,
      'clear-queue': this.clearQueue,
    };
    handlers[e.detail.type]?.();
  };

  private onListAction = (e: CustomEvent<QueueListAction>) => {
    if (this.operationProgress !== null) {
      return;
    }
    const a = e.detail;
    if (a.type === 'item-click') {
      this.onItemClick(a.payload.displayIndex);
    } else if (a.type === 'checkbox-change') {
      this.selectedIndices = updateSelection(this.selectedIndices, a.payload.realIndex, a.payload.checked);
    } else if (a.type === 'queue-item') {
      this.handleQueueItem(a.payload.realIndex);
    } else if (a.type === 'move-to-position') {
      void this.handleMoveToPosition(a.payload.fromIndex, a.payload.toIndex);
    } else if (a.type === 'delete-item') {
      void this.handleDeleteItem(a.payload.realIndex);
    }
  };

  private async handleMoveToPosition(fromIndex: number, toIndex: number) {
    if (this.operationProgress !== null) {
      return;
    }
    this.cancelOperation = false;
    // Optimistic update: the moved item appears at the drop position at
    // once, instead of only after the Sonos move has run and the queue
    // has been read back. The service gets the pre-move items and index,
    // since the optimistic order no longer matches them. The server
    // result replaces the optimistic order when the move settles, so a
    // failed or partial move never leaves a wrong order behind.
    const itemsBeforeMove = this.queueItems;
    const currentIndex = this.selectedQueueIndex;
    const currentItem = itemsBeforeMove[currentIndex];
    this.queueItems = applyMoveToPositionToModel(itemsBeforeMove, fromIndex, toIndex, currentIndex);
    // The reconcile fetch compares the server order against this hash, so
    // it must describe the optimistic order: otherwise a failed move
    // whose server order matches the pre-move order would never revert.
    this.lastQueueHash = this.queueItems.map((item) => item.title).join('|');
    this.optimisticSelectedIndex = currentItem ? this.queueItems.indexOf(currentItem) : null;
    this.beginScrollSuppression();
    this.queueUpdatesPaused = true;
    this.operationProgress = { current: 0, total: 1, label: 'Moving' };
    try {
      await this.store.mediaControlService.moveQueueItemToPosition(
        this.store.activePlayer,
        itemsBeforeMove,
        fromIndex,
        toIndex,
        currentIndex,
        () => this.cancelOperation,
      );
      // Let the Sonos queue settle before reading it back, so the list
      // updates once to the final order instead of jumping through
      // intermediate states.
      await delay(1000);
    } catch (e) {
      console.warn('Error moving queue item', e);
    } finally {
      // Keep controls disabled and updates paused through reconciliation
      // and settling. Deliberately no scrolling here: the list stays
      // exactly where the user left it after the drag.
      try {
        await this.fetchQueueWithRetry();
        // Only once the rows have rendered the reconciled order may the
        // optimistic override and the scroll suppression go away, so the
        // row that became selected does not scroll the list.
        await this.updateComplete;
        const list = this.shadowRoot?.querySelector<QueueList>('sonos-queue-list');
        await list?.updateComplete;
        await new Promise((r) => requestAnimationFrame(r));
      } finally {
        this.optimisticSelectedIndex = null;
        this.queueUpdatesPaused = false;
        this.operationProgress = null;
        this.cancelOperation = false;
        this.suppressScrollThroughSettle();
      }
    }
  }

  private beginScrollSuppression() {
    if (this.suppressScrollTimer !== null) {
      clearTimeout(this.suppressScrollTimer);
      this.suppressScrollTimer = null;
    }
    this.suppressRowScroll = true;
  }

  // Scroll suppression outlives the move by a grace period. The selected
  // index can still correct itself after settling — the optimistic
  // override goes away and a late queue_position state update lands —
  // and that correction must not scroll the list to the playing song.
  // The list stays exactly where the user left it after a drag.
  private suppressScrollThroughSettle() {
    this.beginScrollSuppression();
    this.suppressScrollTimer = setTimeout(() => {
      this.suppressScrollTimer = null;
      this.suppressRowScroll = false;
      this.requestUpdate();
    }, 2000);
  }

  private async handleDeleteItem(index: number) {
    if (this.operationProgress !== null) {
      return;
    }
    this.cancelOperation = false;
    this.operationProgress = { current: 0, total: 1, label: 'Deleting' };
    try {
      const item = this.queueItems[index];
      await this.store.mediaControlService.deleteQueueItem(this.store.activePlayer, index, item?.queueItemId);
    } finally {
      try {
        await this.fetchQueue(true);
      } finally {
        this.operationProgress = null;
        this.cancelOperation = false;
      }
    }
  }

  private progressSetter = (p: OperationProgress | null) => (this.operationProgress = p);
  private cancelChecker = () => this.cancelOperation;

  private async handleQueueItem(index: number) {
    if (this.operationProgress !== null) {
      return;
    }
    this.cancelOperation = false;
    await queueAfterCurrent(this.store, this.store.activePlayer, this.queueItems, index, this.progressSetter, this.cancelChecker, () =>
      this.refetchAndScroll(),
    );
  }

  private handleQueueAfterCurrent = () => this.runBatchOp(queueSelectedAfterCurrent, () => this.exitAndRefetch());
  private handlePlaySelected = () => this.runBatchOp(playSelected, () => this.exitAndRefetch());
  private handleDeleteSelected = () => this.runBatchOp(deleteSelected, () => this.exitAndRefetch());
  private async runBatchOp(fn: typeof queueSelectedAfterCurrent, onDone: () => Promise<void>) {
    if (this.operationProgress !== null) {
      return;
    }
    this.cancelOperation = false;
    await fn(this.store, this.store.activePlayer, this.queueItems, this.selectedIndices, this.progressSetter, this.cancelChecker, onDone);
  }

  private async refetchAndScroll() {
    await this.fetchQueue();
    await this.updateComplete;
    await new Promise((r) => requestAnimationFrame(r));
    const pos = this.store.activePlayer.attributes.queue_position;
    if (pos) {
      this.shadowRoot?.querySelector<QueueList>('sonos-queue-list')?.scrollToItem(pos - 1);
    }
  }

  private async exitAndRefetch() {
    this.exitSelectMode();
    await this.refetchAndScroll();
  }
  private async onItemClick(displayIndex: number) {
    if (this.operationProgress !== null || this.selectMode) {
      return;
    }
    const realIndex = this.showOnlyMatches && this.shownIndices.length > 0 ? this.shownIndices[displayIndex] : displayIndex;
    await this.store.mediaControlService.playQueue(this.store.activePlayer, realIndex);
    this.dispatchEvent(customEvent(MEDIA_ITEM_SELECTED));
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (this.operationProgress === null && e.key === 'Escape' && this.selectMode) {
      this.exitSelectMode();
    }
  };
  private toggleSelectMode = () => {
    if (this.operationProgress !== null) {
      return;
    }
    this.selectMode = !this.selectMode;
    this.selectedIndices = clearSelection();
  };
  private exitSelectMode() {
    this.selectMode = false;
    this.selectedIndices = clearSelection();
  }
  private invertSelection = () => {
    if (this.operationProgress !== null) {
      return;
    }
    this.selectedIndices = invertSelection(this.selectedIndices, this.queueItems.length);
  };

  private clearQueue = async () => {
    if (this.operationProgress !== null) {
      return;
    }
    this.cancelOperation = false;
    this.operationProgress = { current: 0, total: 1, label: 'Deleting' };
    try {
      await this.store.hassService.clearQueue(this.store.activePlayer);
      this.exitSelectMode();
    } finally {
      try {
        await this.fetchQueue(true);
      } finally {
        this.operationProgress = null;
        this.cancelOperation = false;
      }
    }
  };

  static get styles() {
    return [listStyle, ...queueStyles];
  }
}
