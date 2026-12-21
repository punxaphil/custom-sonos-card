import { afterEach, describe, expect, it, vi } from 'vitest';
import Store from '../../../src/model/store';
import { MusicAssistantService } from '../../../src/services/music-assistant-service';
import type { SearchBrowseView } from '../../../src/sections/search/search-browse-view';
import type { SearchResultItem } from '../../../src/sections/search/search.types';
import '../../../src/sections/search/search-bar';
import type { SearchBar } from '../../../src/sections/search/search-bar';

// jsdom has no ResizeObserver, which @lit-labs/virtualizer captures at
// import time; stub it before importing the browse view (same as the
// queue virtualizer tests). The stub never reports a size, so the
// virtualizer renders no rows here — rendered rows are appended by
// hand where a test needs one.
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as never;

await import('../../../src/sections/search/search-browse-view');

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function stubRect(el: HTMLElement, top: number, bottom: number) {
  el.getBoundingClientRect = () => ({ top, bottom, left: 0, right: 100, width: 100, height: bottom - top, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
}

async function makeBrowseView(itemCount: number): Promise<SearchBrowseView> {
  const items: SearchResultItem[] = Array.from({ length: itemCount }, (_, i) => ({
    title: `Track ${i}`,
    uri: `library://track/${i}`,
    mediaType: 'track',
  }));
  const service: MusicAssistantService = Object.create(MusicAssistantService.prototype);
  vi.spyOn(service, 'getCollectionItems').mockResolvedValue({ items, truncated: false });
  const store: Store = Object.create(Store.prototype);
  store.config = { type: 'custom:maxi-media-player' };
  const element = document.createElement('sonos-search-browse-view') as SearchBrowseView;
  element.store = store;
  element.musicAssistantService = service;
  element.item = { title: 'Album', uri: 'library://album/1', mediaType: 'album' };
  document.body.append(element);
  await element.updateComplete;
  // loadCollection resolves asynchronously, then re-renders.
  await vi.waitFor(() => {
    expect(element.shadowRoot!.querySelector('ha-list-base')!.hasAttribute('hidden')).toBe(false);
  });
  await element.updateComplete;
  return element;
}

function pressKey(element: SearchBrowseView, key: 'Home' | 'End') {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  element.shadowRoot!.querySelector('ha-list-base')!.dispatchEvent(event);
  return event;
}

// A rendered row with mocked scroll/focus. Focus must land on the
// inner ha-list-item-button (the element ha-list-base tracks and
// activates), not on the media-row wrapper, which does not delegate
// focus. The row is rendered detached first so the inner item exists
// before the test places the row.
async function fakeRow(element: SearchBrowseView, index: number, top: number, bottom: number) {
  const row = document.createElement('sonos-media-row') as HTMLElement & { store: unknown; item: unknown; updateComplete: Promise<boolean> };
  row.store = element.store;
  row.item = { title: `Track ${index}`, media_content_id: `library://track/${index}`, media_content_type: 'music' };
  row.setAttribute('data-index', String(index));
  row.scrollIntoView = vi.fn();
  row.focus = vi.fn();
  stubRect(row, top, bottom);
  document.body.append(row);
  await row.updateComplete;
  const inner = row.shadowRoot!.querySelector<HTMLElement>('ha-list-item-button')!;
  expect(inner).not.toBeNull();
  inner.focus = vi.fn();
  row.remove();
  return { row, inner };
}

async function mockRowFocus(rows: HTMLElement[]) {
  const inners: HTMLElement[] = [];
  for (const row of rows) {
    await (row as HTMLElement & { updateComplete: Promise<boolean> }).updateComplete;
    row.scrollIntoView = vi.fn();
    row.focus = vi.fn();
    const inner = row.shadowRoot!.querySelector<HTMLElement>('ha-list-item-button')!;
    inner.focus = vi.fn();
    inners.push(inner);
  }
  return inners;
}

describe('search browse Home/End scrolling', () => {
  it('End scrolls only the virtualizer container when the last row is already rendered', async () => {
    const element = await makeBrowseView(150);
    const virtualizer = element.shadowRoot!.querySelector('sonos-lit-virtualizer') as HTMLElement & {
      element: (index: number) => { scrollIntoView: (options?: ScrollIntoViewOptions) => void };
    };
    expect(virtualizer).not.toBeNull();
    const proxy = vi.fn(() => ({ scrollIntoView: vi.fn() }));
    virtualizer.element = proxy;
    stubRect(virtualizer, 100, 400);
    virtualizer.scrollTop = 50;
    virtualizer.scrollTo = vi.fn();
    // Last row rendered (in the overscan range) but below the fold:
    // aligning its bottom with the container bottom is 50 + (456 - 400).
    const { row, inner } = await fakeRow(element, 149, 400, 456);
    virtualizer.append(row);

    const event = pressKey(element, 'End');

    expect(event.defaultPrevented).toBe(true);
    expect(virtualizer.scrollTo).toHaveBeenCalledWith({ top: 106, behavior: 'auto' });
    // The element() proxy would delegate to the row's native
    // scrollIntoView here, scrolling the dashboard too (#211).
    expect(proxy).not.toHaveBeenCalled();
    expect(row.scrollIntoView).not.toHaveBeenCalled();
    expect(inner.focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(row.focus).not.toHaveBeenCalled();
  });

  it('Home scrolls only the virtualizer container when the first row is already rendered', async () => {
    const element = await makeBrowseView(150);
    const virtualizer = element.shadowRoot!.querySelector('sonos-lit-virtualizer') as HTMLElement & {
      element: (index: number) => { scrollIntoView: (options?: ScrollIntoViewOptions) => void };
    };
    const proxy = vi.fn(() => ({ scrollIntoView: vi.fn() }));
    virtualizer.element = proxy;
    stubRect(virtualizer, 100, 400);
    virtualizer.scrollTop = 500;
    virtualizer.scrollTo = vi.fn();
    // First row rendered above the fold: 500 + (44 - 100) = 444.
    const { row, inner } = await fakeRow(element, 0, 44, 100);
    virtualizer.append(row);

    pressKey(element, 'Home');

    expect(virtualizer.scrollTo).toHaveBeenCalledWith({ top: 444, behavior: 'auto' });
    expect(proxy).not.toHaveBeenCalled();
    expect(row.scrollIntoView).not.toHaveBeenCalled();
    expect(inner.focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(row.focus).not.toHaveBeenCalled();
  });

  it('End uses the virtualizer proxy only when the last row is outside the rendered range', async () => {
    const element = await makeBrowseView(150);
    const virtualizer = element.shadowRoot!.querySelector('sonos-lit-virtualizer') as HTMLElement & {
      element: (index: number) => { scrollIntoView: (options?: ScrollIntoViewOptions) => void };
      layoutComplete?: Promise<void>;
    };
    virtualizer.scrollTo = vi.fn();
    // layoutComplete is a getter on the real virtualizer element.
    Object.defineProperty(virtualizer, 'layoutComplete', { value: Promise.resolve() });
    // No rendered rows in jsdom; the proxy scroll renders the target
    // row, simulated by appending it from the proxy call.
    const { row, inner } = await fakeRow(element, 149, 344, 400);
    const proxyScrollIntoView = vi.fn(() => virtualizer.append(row));
    const proxy = vi.fn(() => ({ scrollIntoView: proxyScrollIntoView }));
    virtualizer.element = proxy;

    pressKey(element, 'End');

    expect(proxy).toHaveBeenCalledWith(149);
    expect(proxyScrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
    expect(virtualizer.scrollTo).not.toHaveBeenCalled();
    await vi.waitFor(() => {
      expect(inner.focus).toHaveBeenCalledWith({ preventScroll: true });
    });
    expect(row.scrollIntoView).not.toHaveBeenCalled();
    expect(row.focus).not.toHaveBeenCalled();
  });

  it('does not let the ha-list-base host keydown listener also handle Home/End', async () => {
    const element = await makeBrowseView(150);
    const list = element.shadowRoot!.querySelector<HTMLElement>('ha-list-base')!;
    const virtualizer = element.shadowRoot!.querySelector('sonos-lit-virtualizer') as HTMLElement & {
      element: (index: number) => { scrollIntoView: (options?: ScrollIntoViewOptions) => void };
    };
    virtualizer.element = vi.fn(() => ({ scrollIntoView: vi.fn() }));
    stubRect(virtualizer, 100, 400);
    virtualizer.scrollTop = 50;
    virtualizer.scrollTo = vi.fn();
    const { row } = await fakeRow(element, 149, 400, 456);
    virtualizer.append(row);
    // ha-list-base binds its own Home/End keydown listener on the
    // host element (tinykeys in connectedCallback) and focuses
    // without preventScroll. A bubble-phase handler with plain
    // stopPropagation on the same host would leave it running; the
    // capture handler must stop it before it fires.
    const haListener = vi.fn();
    list.addEventListener('keydown', haListener);

    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, composed: true, cancelable: true }));

    expect(haListener).not.toHaveBeenCalled();
    expect(virtualizer.scrollTo).toHaveBeenCalledWith({ top: 106, behavior: 'auto' });
  });

  it('End in the plain list scrolls only the inner base scroller', async () => {
    const element = await makeBrowseView(3);
    expect(element.shadowRoot!.querySelector('sonos-lit-virtualizer')).toBeNull();
    const list = element.shadowRoot!.querySelector<HTMLElement>('.list')!;
    // In Home Assistant the ha-list-base shadow-root base part owns
    // scrolling (full height, overflow-x hidden makes overflow-y
    // compute to auto); the host does not scroll. Simulate that
    // shadow root: only the inner base may receive the scroll.
    const base = document.createElement('div');
    base.className = 'base';
    list.attachShadow({ mode: 'open' }).append(base);
    stubRect(base, 100, 400);
    base.scrollTop = 50;
    base.scrollTo = vi.fn();
    list.scrollTo = vi.fn();
    const rows = [...element.shadowRoot!.querySelectorAll<HTMLElement>('sonos-media-row')];
    expect(rows).toHaveLength(3);
    const inners = await mockRowFocus(rows);
    stubRect(rows[2], 400, 456);

    pressKey(element, 'End');

    expect(base.scrollTo).toHaveBeenCalledWith({ top: 106, behavior: 'auto' });
    expect(list.scrollTo).not.toHaveBeenCalled();
    expect(rows[2].scrollIntoView).not.toHaveBeenCalled();
    expect(inners[2].focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(rows[2].focus).not.toHaveBeenCalled();
    expect(inners[0].focus).not.toHaveBeenCalled();
  });

  it('Home in the plain list scrolls only the list container', async () => {
    const element = await makeBrowseView(3);
    const list = element.shadowRoot!.querySelector<HTMLElement>('.list')!;
    stubRect(list, 100, 400);
    list.scrollTop = 500;
    list.scrollTo = vi.fn();
    const rows = [...element.shadowRoot!.querySelectorAll<HTMLElement>('sonos-media-row')];
    const inners = await mockRowFocus(rows);
    stubRect(rows[0], 44, 100);

    pressKey(element, 'Home');

    expect(list.scrollTo).toHaveBeenCalledWith({ top: 444, behavior: 'auto' });
    expect(rows[0].scrollIntoView).not.toHaveBeenCalled();
    expect(inners[0].focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(rows[0].focus).not.toHaveBeenCalled();
  });
});

describe('search bar focus', () => {
  it('focuses the input without scrolling the dashboard', async () => {
    const bar = document.createElement('sonos-search-bar') as SearchBar;
    bar.mediaTypes = new Set(['track']);
    document.body.append(bar);
    await bar.updateComplete;
    const input = bar.shadowRoot!.querySelector('input')!;
    input.focus = vi.fn();

    bar.focusInput();
    await bar.updateComplete;
    await Promise.resolve();

    expect(input.focus).toHaveBeenCalledWith({ preventScroll: true });
  });
});
