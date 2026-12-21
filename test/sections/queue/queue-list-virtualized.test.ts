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
  await new Promise((r) => requestAnimationFrame(r));
  expect(element).toHaveBeenCalledWith(600);

  queue.searchHighlightIndex = 650;
  await queue.updateComplete;
  await new Promise((r) => requestAnimationFrame(r));
  expect(element).toHaveBeenCalledWith(650);
});

it('scrolls only the virtualizer container when the target row is already rendered', async () => {
  const queue = makeQueue(727);
  document.body.append(queue);
  await queue.updateComplete;

  const virtualizer = queue.shadowRoot!.querySelector('sonos-lit-virtualizer') as HTMLElement & {
    element: (index: number) => { scrollIntoView: (options?: ScrollIntoViewOptions) => void };
  };
  const element = vi.fn(() => ({ scrollIntoView: vi.fn() }));
  virtualizer.element = element;
  const stubRect = (el: HTMLElement, top: number, bottom: number) => {
    el.getBoundingClientRect = () => ({ top, bottom, left: 0, right: 100, width: 100, height: bottom - top, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
  };
  stubRect(virtualizer, 100, 400);
  virtualizer.scrollTop = 50;
  virtualizer.scrollTo = vi.fn();

  // A rendered row (the usual track-change case: the next song is in
  // the overscan range) must not go through the element() proxy: the
  // proxy delegates to the row's native scrollIntoView, which also
  // scrolls the dashboard around the card (maxi-media-player #211).
  const row = document.createElement('sonos-media-row') as HTMLElement & { store: unknown; item: unknown };
  row.store = queue.store;
  row.item = { title: 'Artist 500 - Song 500', media_content_id: 'id-500', media_content_type: 'music' };
  row.setAttribute('data-real-index', '500');
  row.scrollIntoView = vi.fn();
  stubRect(row, 300, 356);
  virtualizer.append(row);

  queue.scrollToItem(500);
  expect(virtualizer.scrollTo).toHaveBeenCalledWith({ top: 250, behavior: 'smooth' });
  expect(element).not.toHaveBeenCalled();
  expect(row.scrollIntoView).not.toHaveBeenCalled();

  // A row outside the rendered range still goes through the proxy,
  // which scrolls only the virtualizer container in that case.
  queue.scrollToItem(501);
  expect(element).toHaveBeenCalledWith(501);
});

it('keeps virtualized rows full width with the virtualizer as the only scroller', async () => {
  const { QueueList } = await import('../../../src/sections/queue/queue-list');
  const cssText = (QueueList.styles as { cssText: string }).cssText;
  // The virtualizer positions rows absolutely without a width, so the
  // row rule is what keeps controls right-aligned and titles
  // truncating instead of rows shrinking to their content.
  expect(cssText.match(/sonos-media-row\s*\{[^}]*\}/)?.[0] ?? '').toContain('width: 100%');
  const virtualizerRule = cssText.match(/sonos-lit-virtualizer\s*\{[^}]*\}/)?.[0] ?? '';
  expect(virtualizerRule).toContain('width: 100%');
  expect(virtualizerRule).toContain('overflow-y: auto');
  expect(cssText.match(/\.list\.virtualized\s*\{[^}]*\}/)?.[0] ?? '').toContain('overflow: hidden');
  // HA's scrollbar styling does not cross into this shadow root, so
  // both scrollers need their own or macOS overlay scrollbars stay
  // invisible even while scrolling.
  expect(cssText).toContain('sonos-lit-virtualizer::-webkit-scrollbar');
  expect(cssText).toContain('scrollbar-width: thin');

  const queue = makeQueue(727);
  document.body.append(queue);
  await queue.updateComplete;
  expect(queue.shadowRoot!.querySelector('.list')?.classList.contains('virtualized')).toBe(true);
});

it('reserves drag handle space on played and current rows', async () => {
  const queue = makeQueue(10);
  document.body.append(queue);
  await queue.updateComplete;
  const rows = [...queue.shadowRoot!.querySelectorAll('sonos-media-row')] as HTMLElement[];
  await Promise.all(rows.map((row) => (row as unknown as { updateComplete: Promise<boolean> }).updateComplete));

  // selectedIndex is 3: played and current rows get a placeholder so
  // their thumbnail lines up with upcoming rows, which get the handle.
  for (const index of [0, 3]) {
    expect(rows[index].shadowRoot!.querySelector('.drag-handle-placeholder')).not.toBeNull();
    expect(rows[index].shadowRoot!.querySelector('.drag-handle')).toBeNull();
  }
  expect(rows[4].shadowRoot!.querySelector('.drag-handle')).not.toBeNull();
  expect(rows[4].shadowRoot!.querySelector('.drag-handle-placeholder')).toBeNull();
});

it('scrolls to the current track again when the queue grows past the virtualization threshold', async () => {
  const queue = makeQueue(QUEUE_VIRTUALIZE_THRESHOLD);
  document.body.append(queue);
  await queue.updateComplete;
  await new Promise((r) => requestAnimationFrame(r));

  // One more item swaps the plain scroller for a fresh virtualizer at
  // scroll position zero; the unchanged selection must be scrolled
  // to again in the new container.
  queue.displayItems = [...queue.displayItems, { title: 'Artist 100 - Song 100', media_content_id: 'id-100', media_content_type: 'music' }];
  await queue.updateComplete;
  const virtualizer = queue.shadowRoot!.querySelector('sonos-lit-virtualizer') as HTMLElement & {
    element: (index: number) => { scrollIntoView: (options?: ScrollIntoViewOptions) => void };
  };
  const scrollIntoView = vi.fn();
  const element = vi.fn(() => ({ scrollIntoView }));
  virtualizer.element = element;
  await new Promise((r) => requestAnimationFrame(r));
  expect(element).toHaveBeenCalledWith(3);
});

it('scrolls to the highlighted row, not the current track, when the scroller is replaced', async () => {
  const queue = makeQueue(QUEUE_VIRTUALIZE_THRESHOLD);
  queue.searchHighlightIndex = 50;
  document.body.append(queue);
  await queue.updateComplete;
  await new Promise((r) => requestAnimationFrame(r));

  // Growing past the threshold swaps in a fresh virtualizer at
  // scroll position zero. The active search highlight is the row
  // the user is looking at, so it is the one revealed again.
  queue.displayItems = [...queue.displayItems, { title: 'Artist 100 - Song 100', media_content_id: 'id-100', media_content_type: 'music' }];
  await queue.updateComplete;
  const virtualizer = queue.shadowRoot!.querySelector('sonos-lit-virtualizer') as HTMLElement & {
    element: (index: number) => { scrollIntoView: (options?: ScrollIntoViewOptions) => void };
  };
  const element = vi.fn(() => ({ scrollIntoView: vi.fn() }));
  virtualizer.element = element;
  await new Promise((r) => requestAnimationFrame(r));
  expect(element).toHaveBeenCalledWith(50);
  expect(element).not.toHaveBeenCalledWith(3);
});
