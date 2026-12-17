import { afterEach, expect, it, vi } from 'vitest';
import Store from '../../../src/model/store';
import type { QueueList } from '../../../src/sections/queue/queue-list';

// jsdom has no ResizeObserver, which @lit-labs/virtualizer captures at
// import time; stub it before importing the queue list. The stub never
// reports a size, so the virtualizer renders no rows here — that is
// exactly what these tests assert structurally (rows are not all in
// the DOM), while real rendering is verified in the browser.
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as never;

const { QUEUE_VIRTUALIZE_THRESHOLD } = await import('../../../src/sections/queue/queue-list');

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function makeQueue(itemCount: number): QueueList {
  const queue = document.createElement('sonos-queue-list') as QueueList;
  const store: Store = Object.create(Store.prototype);
  store.config = {
    type: 'custom:sonos-card',
    queue: { showItemControls: true, twoLineItems: true },
  };
  store.activePlayer = Object.assign(Object.create(null), { isPlaying: () => true });
  queue.store = store;
  queue.displayItems = Array.from({ length: itemCount }, (_, i) => ({
    title: `Artist ${i} - Song ${i}`,
    media_content_id: `id-${i}`,
    media_content_type: 'music',
  }));
  queue.selectedIndex = 3;
  return queue;
}

it('renders a large queue with the Lit virtualizer instead of every row', async () => {
  const queue = makeQueue(727);
  document.body.append(queue);
  await queue.updateComplete;

  const virtualizer = queue.shadowRoot!.querySelector('sonos-lit-virtualizer') as HTMLElement & { items: unknown[] };
  expect(virtualizer).not.toBeNull();
  expect(virtualizer.hasAttribute('scroller')).toBe(true);
  expect(virtualizer.items).toHaveLength(727);
  // Not all 727 rows exist in the DOM; only the visible range renders.
  expect(queue.shadowRoot!.querySelectorAll('sonos-media-row').length).toBeLessThan(727);
});

it('keeps the plain list for small queues', async () => {
  const queue = makeQueue(QUEUE_VIRTUALIZE_THRESHOLD);
  document.body.append(queue);
  await queue.updateComplete;

  expect(queue.shadowRoot!.querySelector('sonos-lit-virtualizer')).toBeNull();
  expect(queue.shadowRoot!.querySelectorAll('sonos-media-row')).toHaveLength(QUEUE_VIRTUALIZE_THRESHOLD);
});

it('scrolls to a row through the virtualizer element proxy', async () => {
  const queue = makeQueue(727);
  document.body.append(queue);
  await queue.updateComplete;

  const virtualizer = queue.shadowRoot!.querySelector('sonos-lit-virtualizer') as HTMLElement & {
    element: (index: number) => { scrollIntoView: (options?: ScrollIntoViewOptions) => void };
  };
  const scrollIntoView = vi.fn();
  const element = vi.fn(() => ({ scrollIntoView }));
  virtualizer.element = element;

  queue.scrollToItem(500);
  expect(element).toHaveBeenCalledWith(500);
  expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });

  // A new current song scrolls into view even when its row is not in
  // the DOM, and a search highlight does the same.
  queue.selectedIndex = 600;
  await queue.updateComplete;
  expect(element).toHaveBeenCalledWith(600);

  queue.searchHighlightIndex = 650;
  await queue.updateComplete;
  expect(element).toHaveBeenCalledWith(650);
});
