import { css, html, LitElement, PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import type Store from '../../model/store';
import type { MediaPlayerItem } from '../../types';
import { customEvent } from '../../utils/utils';
import { scrollContainerToChild } from '../../utils/scroll-utils';
import type { QueueListAction } from './queue.types';
import '../../components/media-row';
import '../../upstream/resources/virtualizer';

// Above this many items the queue is rendered with Lit's virtualizer
// (@lit-labs/virtualizer, the same sonos-lit-virtualizer the media
// browser and search browse use): only the rows near the viewport
// exist in the DOM, so a queue with hundreds of items neither blocks
// the UI on load nor re-renders every row on each queue refresh.
// Smaller queues keep the plain list, where every row is present for
// drag-and-drop and keyboard focus exactly as before.
export const QUEUE_VIRTUALIZE_THRESHOLD = 100;

interface VirtualizerElement extends HTMLElement {
  element(index: number): { scrollIntoView(options?: ScrollIntoViewOptions): void } | undefined;
  layoutComplete?: Promise<void>;
}

export class QueueList extends LitElement {
  @property({ type: Boolean }) loading = false;
  @property({ type: Boolean }) searchExpanded = false;
  @property({ type: Number }) selectedIndex = -1;
  @property({ type: Number }) searchHighlightIndex = -1;
  @property({ type: Boolean }) selectMode = false;
  @property({ type: Boolean }) operationRunning = false;
  @property({ type: Boolean }) suppressScrollToSelected = false;
  @property({ type: Boolean }) showQueueButton = false;
  @property({ attribute: false }) store!: Store;
  @property({ attribute: false }) displayItems: MediaPlayerItem[] = [];
  @property({ attribute: false }) shownIndices: number[] = [];
  @property({ attribute: false }) selectedIndices = new Set<number>();
  @state() private draggedIndex: number | null = null;
  @state() private dropIndex: number | null = null;
  @state() private dropPosition: 'before' | 'after' | null = null;
  @state() private pointerDragging = false;
  @state() private pointerStartY = 0;
  @state() private pointerOffsetY = 0;
  @state() private dragStartScrollTop = 0;
  private suppressNextClick = false;
  private activePointerId: number | null = null;
  private pendingFocusIndex: number | null = null;
  private autoScrollRaf = 0;
  private autoScrollSpeed = 0;
  private autoScrollClientY: number | null = null;

  private hasScrolledToSelected = false;
  private lastVirtualized: boolean | null = null;
  private pendingScrollFrame = 0;
  private pendingScrollToHighlight = false;

  private get virtualized(): boolean {
    return this.displayItems.length > QUEUE_VIRTUALIZE_THRESHOLD;
  }

  private virtualizerElement(): VirtualizerElement | null {
    return this.shadowRoot?.querySelector<VirtualizerElement>('sonos-lit-virtualizer') ?? null;
  }

  // Index into displayItems for a real queue index (they differ when
  // only search matches are shown).
  private displayIndexFor(realIndex: number, shownIndices: number[] = this.shownIndices): number {
    return shownIndices.length > 0 ? shownIndices.indexOf(realIndex) : realIndex;
  }

  // Scrolls only this list's own container, never the dashboard
  // around the card: a row's scrollIntoView() scrolls every
  // scrollable ancestor, which made the whole dashboard jump on
  // every track change (maxi-media-player #211). Returns whether a
  // scroll was actually started.
  scrollToItem(index: number, block: 'start' | 'nearest' = 'start'): boolean {
    const virtualizer = this.virtualizerElement();
    if (virtualizer) {
      const realIndex = this.shownIndices.length > 0 ? this.shownIndices[index] : index;
      const row = this.shadowRoot?.querySelector<HTMLElement>(`sonos-media-row[data-real-index="${realIndex}"]`);
      if (row) {
        // The row is rendered, so move the virtualizer container
        // directly. The element() proxy would delegate to the row's
        // native scrollIntoView() here and scroll the dashboard too.
        scrollContainerToChild(virtualizer, row, block);
        return true;
      }
      // The target row is outside the rendered range and not in the
      // DOM; the virtualizer's element() proxy scrolls its own
      // container to it in that case.
      const proxy = virtualizer.element(index);
      proxy?.scrollIntoView({ behavior: 'smooth', block });
      return proxy !== undefined;
    }
    const container = this.shadowRoot?.querySelector<HTMLElement>('.list');
    const row = this.shadowRoot?.querySelectorAll<HTMLElement>('sonos-media-row')?.[index];
    if (!container || !row) {
      return false;
    }
    scrollContainerToChild(container, row, block);
    return true;
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener('keydown', this.onDragKeyDown);
    this.pointerDragging = false;
    this.pointerOffsetY = 0;
    this.activePointerId = null;
    this.pendingFocusIndex = null;
    if (this.pendingScrollFrame !== 0) {
      cancelAnimationFrame(this.pendingScrollFrame);
      this.pendingScrollFrame = 0;
    }
    this.suppressNextClick = false;
    this.clearDragState();
  }

  render() {
    return html`
      <div
        class="list ${this.searchExpanded ? 'search-active' : ''} ${this.virtualized ? 'virtualized' : ''}"
        @pointermove=${this.onPointerMove}
        @pointerup=${this.onPointerUp}
        @pointercancel=${this.onPointerCancel}
      >
        <div class="loading" ?hidden=${!this.loading}><ha-spinner></ha-spinner></div>
        ${
          this.virtualized
            ? html`<sonos-lit-virtualizer
                scroller
                ?hidden=${this.loading}
                .items=${this.displayItems}
                .renderItem=${(item: MediaPlayerItem, index: number) => this.renderQueueItem(item, index)}
              ></sonos-lit-virtualizer>`
            : html`<ha-list-base ?hidden=${this.loading}> ${this.displayItems.map((item, index) => this.renderQueueItem(item, index))} </ha-list-base>`
        }
      </div>
    `;
  }

  private renderQueueItem = (item: MediaPlayerItem, index: number) => {
    const queueConfig = this.store?.config?.queue ?? {};
    const showItemControls = queueConfig.showItemControls ?? true;
    const twoLineItems = queueConfig.twoLineItems ?? true;
    const showDeleteButton = queueConfig.showDeleteButton ?? true;
    const lastShownIndex = this.shownIndices.length > 0 ? Math.max(...this.shownIndices) : this.displayItems.length - 1;
    const realIndex = this.shownIndices.length > 0 ? this.shownIndices[index] : index;
    const isSelected = this.selectedIndex >= 0 && realIndex === this.selectedIndex;
    const isPlaying = isSelected && this.store.activePlayer.isPlaying();
    const isSearchHighlight = this.searchHighlightIndex === realIndex;
    const isChecked = this.selectedIndices.has(realIndex);
    const queueButtonDisabled = isSelected || (this.selectedIndex >= 0 && realIndex === this.selectedIndex + 1);
    // Drag handle is only on upcoming rows: dragging an
    // already-played song back into the queue never landed
    // right, so played songs can no longer be dragged. They
    // still get the right-side Play next button (in a grey
    // circle, like the upcoming rows) so one can be played
    // again, but no delete. Upcoming rows can be reordered
    // in both directions. Delete is only for items after the
    // current one.
    const afterCurrent = realIndex > this.selectedIndex;
    return html`
      <sonos-media-row
        data-real-index=${realIndex}
        @click=${() => this.onRowClick(index)}
        .item=${item}
        .selected=${isSelected}
        .playing=${isPlaying}
        .played=${this.selectedIndex >= 0 && realIndex < this.selectedIndex}
        .searchHighlight=${isSearchHighlight}
        .showCheckbox=${this.selectMode}
        .showQueueButton=${this.showQueueButton}
        .queueButtonDisabled=${queueButtonDisabled}
        .checked=${isChecked}
        .twoLine=${twoLineItems}
        .showItemControls=${showItemControls && !this.selectMode && !isSelected}
        .showDragHandle=${showItemControls && !this.selectMode && this.selectedIndex >= 0 && afterCurrent}
        .reserveDragHandleSpace=${showItemControls && !this.selectMode && this.selectedIndex >= 0 && !afterCurrent}
        .canPlayNext=${showItemControls && !this.selectMode && !isSelected}
        .canDelete=${showDeleteButton && afterCurrent}
        .canMoveUp=${showItemControls && !this.selectMode && this.selectedIndex >= 0 && realIndex > this.selectedIndex + 1}
        .canMoveDown=${showItemControls && !this.selectMode && this.selectedIndex >= 0 && afterCurrent && realIndex < lastShownIndex}
        .controlsDisabled=${this.operationRunning}
        .dropPosition=${this.dropIndex === realIndex ? this.dropPosition : null}
        .dragging=${this.draggedIndex === realIndex}
        .dragOffsetY=${this.pointerDragging && this.draggedIndex === realIndex ? this.pointerOffsetY : null}
        @pointer-drag-start=${(e: CustomEvent<{ pointerId: number; clientY: number }>) => this.onPointerDragStart(realIndex, e)}
        @checkbox-change=${(e: CustomEvent<{ checked: boolean }>) =>
          this.dispatchAction({ type: 'checkbox-change', payload: { realIndex, checked: e.detail.checked } })}
        @queue-item=${() => this.dispatchAction({ type: 'queue-item', payload: { realIndex } })}
        @move-up=${() => this.onKeyboardMove(realIndex, -1)}
        @move-down=${() => this.onKeyboardMove(realIndex, 1)}
        @delete-item=${() => this.dispatchAction({ type: 'delete-item', payload: { realIndex } })}
        .store=${this.store}
      ></sonos-media-row>
    `;
  };

  private onRowClick(displayIndex: number) {
    if (this.suppressNextClick) {
      this.suppressNextClick = false;
      return;
    }
    if (this.operationRunning) {
      return;
    }
    this.dispatchAction({ type: 'item-click', payload: { displayIndex } });
  }

  private onPointerDragStart(realIndex: number, e: CustomEvent<{ pointerId: number; clientY: number }>) {
    if (this.selectMode || this.operationRunning) {
      return;
    }
    this.pointerDragging = true;
    this.activePointerId = e.detail.pointerId;
    this.draggedIndex = realIndex;
    this.pointerStartY = e.detail.clientY;
    this.pointerOffsetY = 0;
    this.dragStartScrollTop = this.listElement()?.scrollTop ?? 0;
    this.dropIndex = null;
    this.dropPosition = null;
    window.addEventListener('keydown', this.onDragKeyDown);
  }

  // Escape cancels a drag in progress, like native drag and drop did.
  private onDragKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !this.pointerDragging) {
      return;
    }
    window.removeEventListener('keydown', this.onDragKeyDown);
    this.pointerDragging = false;
    this.pointerOffsetY = 0;
    this.activePointerId = null;
    this.clearDragState();
    this.suppressNextClick = true;
    setTimeout(() => {
      this.suppressNextClick = false;
    }, 300);
  };

  private onPointerMove(e: PointerEvent) {
    // Only the pointer that started the drag may steer it: a second
    // finger touching the list must not hijack the drop target.
    if (!this.pointerDragging || this.draggedIndex === null || e.pointerId !== this.activePointerId) {
      return;
    }
    this.pointerOffsetY = this.dragOffsetForY(e.clientY);
    this.updateDropTarget(e.clientY);
    this.updateAutoScroll(e.clientY);
  }

  private dragOffsetForY(clientY: number): number {
    const scrollTop = this.listElement()?.scrollTop ?? 0;
    return clientY - this.pointerStartY + (scrollTop - this.dragStartScrollTop);
  }

  private updateDropTarget(clientY: number) {
    const target = this.dropTargetFromY(clientY);
    if (target) {
      this.dropIndex = target.index;
      this.dropPosition = target.position;
    }
  }

  private listElement(): HTMLElement | null {
    // The virtualizer is the scroller for large queues; the plain
    // list div scrolls otherwise.
    return this.virtualizerElement() ?? this.shadowRoot?.querySelector<HTMLElement>('.list') ?? null;
  }

  private updateAutoScroll(clientY: number) {
    const list = this.listElement();
    if (!list) {
      return;
    }
    this.autoScrollClientY = clientY;
    const rect = list.getBoundingClientRect();
    const zone = 70;
    let speed = 0;
    if (clientY < rect.top + zone) {
      speed = -(8 * (1 - Math.max(0, clientY - rect.top) / zone) + 2);
    } else if (clientY > rect.bottom - zone) {
      speed = 8 * (1 - Math.max(0, rect.bottom - clientY) / zone) + 2;
    }
    this.autoScrollSpeed = speed;
    if (speed !== 0 && this.autoScrollRaf === 0) {
      this.autoScrollRaf = requestAnimationFrame(() => this.autoScrollTick());
    } else if (speed === 0) {
      this.stopAutoScroll();
    }
  }

  private autoScrollTick() {
    const list = this.listElement();
    if (!list || this.draggedIndex === null || this.autoScrollSpeed === 0) {
      this.stopAutoScroll();
      return;
    }
    list.scrollTop += this.autoScrollSpeed;
    if (this.autoScrollClientY !== null) {
      if (this.pointerDragging) {
        this.pointerOffsetY = this.dragOffsetForY(this.autoScrollClientY);
      }
      this.updateDropTarget(this.autoScrollClientY);
    }
    this.autoScrollRaf = requestAnimationFrame(() => this.autoScrollTick());
  }

  private stopAutoScroll() {
    if (this.autoScrollRaf !== 0) {
      cancelAnimationFrame(this.autoScrollRaf);
      this.autoScrollRaf = 0;
    }
    this.autoScrollSpeed = 0;
    this.autoScrollClientY = null;
  }

  private dropTargetFromY(clientY: number): { index: number; position: 'before' | 'after' } | null {
    const rows = [...(this.shadowRoot?.querySelectorAll('sonos-media-row') ?? [])];
    let lastRealIndex: number | null = null;
    for (let i = 0; i < rows.length; i++) {
      // In a virtualized list only the visible rows are in the DOM, so
      // the row's position among them is not its queue index; each row
      // carries its real index.
      const realIndex = Number(rows[i].getAttribute('data-real-index') ?? i);
      if (realIndex === this.draggedIndex) {
        continue;
      }
      const rect = rows[i].getBoundingClientRect();
      if (clientY < rect.top) {
        return { index: realIndex, position: 'before' };
      }
      if (clientY <= rect.bottom) {
        return { index: realIndex, position: clientY < rect.top + rect.height / 2 ? 'before' : 'after' };
      }
      lastRealIndex = realIndex;
    }
    return lastRealIndex !== null ? { index: lastRealIndex, position: 'after' } : null;
  }

  private onPointerUp(e: PointerEvent) {
    if (!this.pointerDragging || e.pointerId !== this.activePointerId) {
      return;
    }
    this.activePointerId = null;
    window.removeEventListener('keydown', this.onDragKeyDown);
    const moved = Math.abs(this.pointerOffsetY) > 8;
    if (moved && this.dropIndex !== null && this.dropPosition) {
      this.onDrop(this.dropIndex, this.dropPosition);
    } else {
      this.clearDragState();
    }
    this.pointerDragging = false;
    this.pointerOffsetY = 0;
    if (moved) {
      this.suppressNextClick = true;
      setTimeout(() => {
        this.suppressNextClick = false;
      }, 300);
    }
  }

  private onPointerCancel(e: PointerEvent) {
    if (e.pointerId !== this.activePointerId) {
      return;
    }
    window.removeEventListener('keydown', this.onDragKeyDown);
    this.pointerDragging = false;
    this.pointerOffsetY = 0;
    this.activePointerId = null;
    this.clearDragState();
  }

  private onKeyboardMove(realIndex: number, direction: -1 | 1) {
    if (this.operationRunning || this.selectMode || this.selectedIndex < 0) {
      return;
    }
    const toIndex = realIndex + direction;
    const lastShownIndex = this.shownIndices.length > 0 ? Math.max(...this.shownIndices) : this.displayItems.length - 1;
    if (toIndex <= this.selectedIndex || toIndex > lastShownIndex) {
      return;
    }
    // Rows are reused by position, so without this the focused handle
    // would end up on the song that took the moved song's place, and a
    // second arrow press would move that song back. Restore focus to
    // the moved song's handle when the operation settles.
    this.pendingFocusIndex = toIndex;
    this.dispatchAction({ type: 'move-to-position', payload: { fromIndex: realIndex, toIndex } });
  }

  protected updated(changed: PropertyValues): void {
    this.scrollToSelectedOrHighlight(changed);
    if (this.pendingFocusIndex === null || this.operationRunning) {
      return;
    }
    if (!changed.has('operationRunning') && !changed.has('displayItems')) {
      return;
    }
    const realIndex = this.pendingFocusIndex;
    this.pendingFocusIndex = null;
    // Only restore focus if it is still on a row in this list; if the
    // user moved focus elsewhere during the operation, leave it there.
    if (!(this.shadowRoot?.activeElement instanceof HTMLElement) || this.shadowRoot.activeElement.tagName !== 'SONOS-MEDIA-ROW') {
      return;
    }
    void this.focusRowHandle(realIndex);
  }

  // The list owns scrolling to the selected/highlighted row, in
  // both the plain and the virtualized list: rows scrolling
  // themselves into view also scrolled the dashboard around the
  // card (maxi-media-player #211), and in a virtualized list the
  // row may not even exist in the DOM.
  private scrollToSelectedOrHighlight(changed: PropertyValues): void {
    // Crossing the virtualization threshold swaps the scroller for a
    // fresh one at scroll position zero, so the current track has to
    // be scrolled to again even if the selection did not change.
    const scrollerReplaced = this.lastVirtualized !== null && this.lastVirtualized !== this.virtualized;
    if (scrollerReplaced) {
      this.hasScrolledToSelected = false;
    }
    this.lastVirtualized = this.virtualized;
    const scrollSuppressed = this.suppressScrollToSelected || this.draggedIndex !== null;
    if (changed.has('selectedIndex')) {
      // A new selection has not been revealed yet, so the previous
      // track's scroll must not count for it — in particular when
      // the change arrives while loading (switching Music Assistant
      // players), where only loading/displayItems change afterwards
      // and would otherwise never trigger the reveal. A change
      // received under drag suppression counts as handled instead:
      // the list stays where the user left it after a drag, also on
      // later refreshes.
      this.hasScrolledToSelected = scrollSuppressed;
    }
    // Turning "show only matches" on or off moves the highlighted
    // row (or the current row when nothing is highlighted) to a
    // different displayed position without changing either index,
    // and can leave it offscreen. Compare the target's displayed
    // position under the old and new filtering: an ordinary queue
    // refresh passes a fresh shownIndices array too, but leaves the
    // position unchanged and must not scroll.
    const scrollTargetIndex = this.searchHighlightIndex >= 0 ? this.searchHighlightIndex : this.selectedIndex;
    const previousShownIndices = changed.get('shownIndices');
    const filteringMovedTarget =
      scrollTargetIndex >= 0 &&
      Array.isArray(previousShownIndices) &&
      this.displayIndexFor(scrollTargetIndex) >= 0 &&
      this.displayIndexFor(scrollTargetIndex, previousShownIndices) !== this.displayIndexFor(scrollTargetIndex);
    if (!scrollSuppressed && this.searchHighlightIndex >= 0 && (changed.has('searchHighlightIndex') || filteringMovedTarget || scrollerReplaced)) {
      this.pendingScrollToHighlight = true;
    }
    if (!scrollSuppressed && this.searchHighlightIndex < 0 && filteringMovedTarget) {
      this.hasScrolledToSelected = false;
    }
    if (this.loading || scrollSuppressed) {
      return;
    }
    // Scroll on track change, and once when the queue first shows
    // (items, selection and loading can arrive in any order, so keep
    // trying on those changes until a scroll actually happened).
    // Later queue refreshes with the same selection must not yank
    // the list away from where the user scrolled it.
    const relevantChange = changed.has('selectedIndex') || changed.has('displayItems') || changed.has('loading');
    const selectedScroll = this.selectedIndex >= 0 && relevantChange && (changed.has('selectedIndex') || !this.hasScrolledToSelected);
    if (!this.pendingScrollToHighlight && !selectedScroll) {
      return;
    }
    if (this.pendingScrollFrame !== 0) {
      return;
    }
    // Wait a frame before measuring: on the first render the rows
    // have not established their height yet, so measuring now would
    // target the wrong offset. Recheck suppression after the wait —
    // a drag may have started meanwhile.
    this.pendingScrollFrame = requestAnimationFrame(() => {
      this.pendingScrollFrame = 0;
      if (this.suppressScrollToSelected || this.draggedIndex !== null) {
        // A drag started during the wait: drop the pending scroll
        // and count the selection as handled, as above.
        this.pendingScrollToHighlight = false;
        this.hasScrolledToSelected = true;
        return;
      }
      if (this.loading) {
        // Keep the pending highlight (and the not-yet-scrolled
        // selection) for when loading finishes; that update
        // retriggers this method.
        return;
      }
      const toHighlight = this.pendingScrollToHighlight;
      this.pendingScrollToHighlight = false;
      if (toHighlight && this.searchHighlightIndex >= 0) {
        const displayIndex = this.displayIndexFor(this.searchHighlightIndex);
        if (displayIndex >= 0 && this.scrollToItem(displayIndex)) {
          // The highlight took priority over revealing the current
          // track (for example a restored queue search coalesced
          // with the initial scroll), so count initialization as
          // handled: a later refresh must not yank the list back
          // to the playing track and lose the search position.
          this.hasScrolledToSelected = true;
        }
        return;
      }
      if (this.selectedIndex < 0) {
        return;
      }
      const displayIndex = this.displayIndexFor(this.selectedIndex);
      // Record a failed attempt (the row has not arrived yet) as not
      // scrolled, so the next items update retries it.
      this.hasScrolledToSelected = displayIndex >= 0 && this.scrollToItem(displayIndex);
    });
  }

  private async focusRowHandle(realIndex: number): Promise<void> {
    const findRow = () => this.shadowRoot?.querySelector(`sonos-media-row[data-real-index="${realIndex}"]`);
    let row = findRow();
    if (!row) {
      // The moved row is outside the rendered range: scroll it into
      // view through the virtualizer, then focus once it exists.
      const displayIndex = this.displayIndexFor(realIndex);
      const virtualizer = this.virtualizerElement();
      if (displayIndex < 0 || !virtualizer) {
        return;
      }
      // The row is outside the rendered range, so the proxy scrolls
      // only the virtualizer container (it delegates to the row's
      // native scrollIntoView() only for rendered rows, which would
      // scroll the dashboard as well).
      virtualizer.element(displayIndex)?.scrollIntoView({ block: 'nearest' });
      await virtualizer.layoutComplete;
      await new Promise((resolve) => requestAnimationFrame(resolve));
      row = findRow();
    } else {
      const displayIndex = this.displayIndexFor(realIndex);
      if (displayIndex >= 0) {
        this.scrollToItem(displayIndex, 'nearest');
      }
    }
    // preventScroll: focusing must not scroll the dashboard either;
    // the container scroll above already put the row in view.
    row?.shadowRoot?.querySelector<HTMLElement>('.drag-handle')?.focus({ preventScroll: true });
  }

  private onDrop(targetIndex: number, position: 'before' | 'after') {
    if (this.operationRunning || this.draggedIndex === null) {
      return;
    }
    const fromIndex = this.draggedIndex;
    let toIndex: number;
    if (targetIndex <= this.selectedIndex) {
      // Dropping on a played row or the current row puts the item right
      // after the current one. A played item dragged back lands at the
      // current index, since removing it shifts the current item down one.
      toIndex = fromIndex < this.selectedIndex ? this.selectedIndex : this.selectedIndex + 1;
    } else {
      // The item lands at the place the user aimed at in the list as
      // shown — except for an upcoming item dragged down, where the
      // removal shifts the target row up one: subtracting one there puts
      // the item immediately before the target row, which is where it
      // belongs when reordering the upcoming songs. A played item
      // dragged down is re-queued at the place it was dropped, so it
      // keeps the shown index (subtracting one there landed it one step
      // too early). Clamp to the last shown row so dropping after the
      // last row lands at the end instead of past it.
      toIndex = position === 'before' ? targetIndex : targetIndex + 1;
      if (fromIndex > this.selectedIndex && fromIndex < toIndex) {
        toIndex -= 1;
      }
      const lastShown = this.shownIndices.length > 0 ? Math.max(...this.shownIndices) : this.displayItems.length - 1;
      toIndex = Math.min(toIndex, lastShown);
    }
    if (fromIndex !== toIndex) {
      this.dispatchAction({ type: 'move-to-position', payload: { fromIndex, toIndex } });
    }
    this.clearDragState();
  }

  private clearDragState() {
    this.draggedIndex = null;
    this.dropIndex = null;
    this.dropPosition = null;
    this.stopAutoScroll();
  }

  private dispatchAction(action: QueueListAction) {
    this.dispatchEvent(customEvent('queue-list-action', action));
  }

  static styles = css`
    :host {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-height: 0;
      overflow: hidden;
    }
    [hidden] {
      display: none !important;
    }
    .list {
      overflow-y: auto;
      overflow-x: hidden;
      position: relative;
      flex: 1;
      min-height: 0;
      display: flex;
      flex-direction: column;
      --mdc-icon-button-size: 1.5em;
      --mdc-icon-size: 1em;
    }
    .list.search-active {
      padding-top: 3rem;
    }
    /* Large queues: the virtualizer is the scroller and only renders
       the rows near the viewport. The outer list must not scroll as
       well, or the virtualizer's own scrollbar never shows. */
    .list.virtualized {
      overflow: hidden;
    }
    sonos-lit-virtualizer {
      display: block;
      flex: 1;
      width: 100%;
      min-height: 0;
      overflow-y: auto;
      overflow-x: hidden;
    }
    /* Neither scroller inherits HA's scrollbar styling (it does not
       cross into this shadow root), so on macOS both fall back to
       overlay scrollbars that stay invisible even while scrolling.
       Style them the way HA styles its own scrollers: defining the
       webkit scrollbar forces a classic, always-visible bar. */
    .list,
    sonos-lit-virtualizer {
      scrollbar-width: thin;
      scrollbar-color: var(--scrollbar-thumb-color, rgba(127, 127, 127, 0.5)) transparent;
    }
    .list::-webkit-scrollbar,
    sonos-lit-virtualizer::-webkit-scrollbar {
      width: 8px;
      height: 8px;
    }
    .list::-webkit-scrollbar-track,
    sonos-lit-virtualizer::-webkit-scrollbar-track {
      background: transparent;
    }
    .list::-webkit-scrollbar-thumb,
    sonos-lit-virtualizer::-webkit-scrollbar-thumb {
      background: var(--scrollbar-thumb-color, rgba(127, 127, 127, 0.5));
      border-radius: 4px;
    }
    /* The virtualizer positions rows absolutely without a width, so
       without this they shrink to their content: the controls sit
       right after the title instead of at the right edge, and long
       titles push them out of the card instead of truncating. */
    sonos-media-row {
      width: 100%;
      box-sizing: border-box;
    }
    .loading {
      display: flex;
      justify-content: center;
      padding: 2rem;
    }
  `;
}

customElements.define('sonos-queue-list', QueueList);
