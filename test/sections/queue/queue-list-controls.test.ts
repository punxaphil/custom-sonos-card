import { LitElement } from 'lit';
import { afterEach, expect, it, vi } from 'vitest';
import '../../../src/sections/queue/queue-list';
import type { QueueList } from '../../../src/sections/queue/queue-list';
import Store from '../../../src/model/store';

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function visibleControls(row: Element): string[] {
  const container = row.shadowRoot!.querySelector<HTMLElement>('.item-controls');
  if (!container || container.hasAttribute('hidden')) {
    return [];
  }
  const controls = [...row.shadowRoot!.querySelectorAll<HTMLElement>('.item-control')];
  return controls.filter((c) => !c.hasAttribute('hidden')).map((c) => c.getAttribute('title') ?? '');
}

it('shows a drag handle first in every upcoming row, and only a trash delete after it, with two-line rows', async () => {
  const queue = document.createElement('sonos-queue-list') as QueueList;
  const store: Store = Object.create(Store.prototype);
  store.config = {
    type: 'custom:sonos-card',
    queue: { showItemControls: true, twoLineItems: true },
  };
  store.activePlayer = Object.assign(Object.create(null), { isPlaying: () => true });
  queue.store = store;
  queue.displayItems = ['Amy Shark - The Biggest Dick', "Amy Shark - It's Kinda Hot", 'Amy Shark - Child of Divorce', 'Amy Shark - Our Last Fight'].map(
    (title) => ({ title, media_content_id: title, media_content_type: 'music' }),
  );
  queue.selectedIndex = 1;
  queue.showQueueButton = true;
  const action = vi.fn();
  queue.addEventListener('queue-list-action', action);
  document.body.append(queue);
  await queue.updateComplete;

  const rows = [...queue.shadowRoot!.querySelectorAll<LitElement>('sonos-media-row')];
  rows.forEach((row) => (row.scrollIntoView = vi.fn()));
  await Promise.all(rows.map((row) => row.updateComplete));

  // Played item: no drag handle, but the right-side Play next button in
  // a grey circle (no delete), and no left Play next button any more.
  expect(rows[0].shadowRoot!.querySelector('.drag-handle')).toBeNull();
  expect(visibleControls(rows[0])).toEqual(['Play next']);
  expect(rows[0].shadowRoot!.querySelector('.queue-btn')).toBeNull();
  // Current item: no drag handle, no controls.
  expect(rows[1].shadowRoot!.querySelector('.drag-handle')).toBeNull();
  expect(visibleControls(rows[1])).toEqual([]);
  // Upcoming items: drag handle first, Play next and the trash delete.
  expect(rows[2].shadowRoot!.querySelector('.drag-handle')).not.toBeNull();
  expect(visibleControls(rows[2])).toEqual(['Play next', 'Delete from queue']);
  expect(rows[3].shadowRoot!.querySelector('.drag-handle')).not.toBeNull();
  expect(visibleControls(rows[3])).toEqual(['Play next', 'Delete from queue']);
  // The next song (row 2, right after the current one) has its Play next
  // greyed out: it is already next, so there is nothing to move. The
  // played song and the song after that stay enabled.
  const playNextButton = (row: LitElement) => row.shadowRoot!.querySelector<HTMLElement>('.item-control[title="Play next"]')!;
  expect(playNextButton(rows[0]).hasAttribute('disabled')).toBe(false);
  expect(playNextButton(rows[2]).hasAttribute('disabled')).toBe(true);
  expect(playNextButton(rows[3]).hasAttribute('disabled')).toBe(false);
  // No move buttons anywhere.
  expect(document.body.textContent).not.toContain('Move up');
  expect(document.body.textContent).not.toContain('Move down');
  // Two-line title/artist on the current item.
  expect(rows[1].shadowRoot!.querySelector('.queue-title')?.textContent).toBe("It's Kinda Hot");
  expect(rows[1].shadowRoot!.querySelector('.queue-artist')?.textContent).toBe('Amy Shark');

  // Clicking delete dispatches the matching list action with the real index.
  const trash = [...rows[2].shadowRoot!.querySelectorAll<HTMLElement>('.item-control')].find((c) => c.getAttribute('title') === 'Delete from queue')!;
  trash.click();
  expect(action).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ detail: { type: 'delete-item', payload: { realIndex: 2 } } }));

  // Clicking Play next on a song that is not already next dispatches
  // queue-item with the real index.
  const playNext = [...rows[3].shadowRoot!.querySelectorAll<HTMLElement>('.item-control')].find((c) => c.getAttribute('title') === 'Play next')!;
  playNext.click();
  expect(action).toHaveBeenCalledTimes(2);
  expect(action).toHaveBeenLastCalledWith(expect.objectContaining({ detail: { type: 'queue-item', payload: { realIndex: 3 } } }));
});

it('shows the same row controls in the one-line layout', async () => {
  const queue = document.createElement('sonos-queue-list') as QueueList;
  const store: Store = Object.create(Store.prototype);
  store.config = {
    type: 'custom:sonos-card',
    queue: { showItemControls: true, twoLineItems: false },
  };
  store.activePlayer = Object.assign(Object.create(null), { isPlaying: () => true });
  queue.store = store;
  queue.displayItems = ['Amy Shark - The Biggest Dick', "Amy Shark - It's Kinda Hot", 'Amy Shark - Child of Divorce', 'Amy Shark - Our Last Fight'].map(
    (title) => ({ title, media_content_id: title, media_content_type: 'music' }),
  );
  queue.selectedIndex = 1;
  queue.showQueueButton = true;
  document.body.append(queue);
  await queue.updateComplete;

  const rows = [...queue.shadowRoot!.querySelectorAll<LitElement>('sonos-media-row')];
  rows.forEach((row) => (row.scrollIntoView = vi.fn()));
  await Promise.all(rows.map((row) => row.updateComplete));

  // Played row: right-side Play next in a grey circle, no handle, no delete.
  expect(rows[0].shadowRoot!.querySelector('.drag-handle')).toBeNull();
  expect(visibleControls(rows[0])).toEqual(['Play next']);
  // Current row: no handle, no controls.
  expect(rows[1].shadowRoot!.querySelector('.drag-handle')).toBeNull();
  expect(visibleControls(rows[1])).toEqual([]);
  // Next song: Play next greyed out.
  const playNextButton = (row: LitElement) => row.shadowRoot!.querySelector<HTMLElement>('.item-control[title="Play next"]')!;
  expect(playNextButton(rows[2]).hasAttribute('disabled')).toBe(true);
  // Upcoming rows: handle, Play next and delete.
  expect(rows[2].shadowRoot!.querySelector('.drag-handle')).not.toBeNull();
  expect(visibleControls(rows[2])).toEqual(['Play next', 'Delete from queue']);
  expect(rows[3].shadowRoot!.querySelector('.drag-handle')).not.toBeNull();
  expect(visibleControls(rows[3])).toEqual(['Play next', 'Delete from queue']);
  expect(playNextButton(rows[3]).hasAttribute('disabled')).toBe(false);
});

it('shows the row controls and two-line rows by default, with no queue config', async () => {
  const queue = document.createElement('sonos-queue-list') as QueueList;
  const store: Store = Object.create(Store.prototype);
  store.config = { type: 'custom:sonos-card' };
  store.activePlayer = Object.assign(Object.create(null), { isPlaying: () => true });
  queue.store = store;
  queue.displayItems = ['Amy Shark - The Biggest Dick', "Amy Shark - It's Kinda Hot", 'Amy Shark - Child of Divorce', 'Amy Shark - Our Last Fight'].map(
    (title) => ({ title, media_content_id: title, media_content_type: 'music' }),
  );
  queue.selectedIndex = 1;
  queue.showQueueButton = true;
  document.body.append(queue);
  await queue.updateComplete;

  const rows = [...queue.shadowRoot!.querySelectorAll<LitElement>('sonos-media-row')];
  rows.forEach((row) => (row.scrollIntoView = vi.fn()));
  await Promise.all(rows.map((row) => row.updateComplete));

  // Two-line rows by default.
  expect(rows[1].shadowRoot!.querySelector('.queue-title')?.textContent).toBe("It's Kinda Hot");
  expect(rows[1].shadowRoot!.querySelector('.queue-artist')?.textContent).toBe('Amy Shark');
  // Controls by default: played row gets Play next (no handle, no delete),
  // upcoming rows get a handle, Play next and the trash can, and the next
  // song's Play next is greyed out.
  expect(rows[0].shadowRoot!.querySelector('.drag-handle')).toBeNull();
  expect(visibleControls(rows[0])).toEqual(['Play next']);
  expect(rows[1].shadowRoot!.querySelector('.drag-handle')).toBeNull();
  expect(visibleControls(rows[1])).toEqual([]);
  const playNextButton = (row: LitElement) => row.shadowRoot!.querySelector<HTMLElement>('.item-control[title="Play next"]')!;
  expect(rows[2].shadowRoot!.querySelector('.drag-handle')).not.toBeNull();
  expect(visibleControls(rows[2])).toEqual(['Play next', 'Delete from queue']);
  expect(playNextButton(rows[2]).hasAttribute('disabled')).toBe(true);
  expect(rows[3].shadowRoot!.querySelector('.drag-handle')).not.toBeNull();
  expect(visibleControls(rows[3])).toEqual(['Play next', 'Delete from queue']);
  expect(playNextButton(rows[3]).hasAttribute('disabled')).toBe(false);
});

it('moves a row with a touch drag from the handle and suppresses the tap that follows', async () => {
  const queue = document.createElement('sonos-queue-list') as QueueList;
  const store: Store = Object.create(Store.prototype);
  store.config = {
    type: 'custom:sonos-card',
    queue: { showItemControls: true, twoLineItems: true },
  };
  store.activePlayer = Object.assign(Object.create(null), { isPlaying: () => true });
  queue.store = store;
  queue.displayItems = ['Amy Shark - The Biggest Dick', "Amy Shark - It's Kinda Hot", 'Amy Shark - Child of Divorce', 'Amy Shark - Our Last Fight'].map(
    (title) => ({ title, media_content_id: title, media_content_type: 'music' }),
  );
  queue.selectedIndex = 1;
  const action = vi.fn();
  queue.addEventListener('queue-list-action', action);
  document.body.append(queue);
  await queue.updateComplete;

  const rows = [...queue.shadowRoot!.querySelectorAll<LitElement>('sonos-media-row')];
  rows.forEach((row) => (row.scrollIntoView = vi.fn()));
  await Promise.all(rows.map((row) => row.updateComplete));
  rows.forEach((row, i) => {
    row.getBoundingClientRect = () =>
      ({ top: i * 60, bottom: (i + 1) * 60, height: 60, left: 0, right: 300, width: 300, x: 0, y: i * 60, toJSON: () => ({}) }) as DOMRect;
  });
  const list = queue.shadowRoot!.querySelector<HTMLElement>('.list')!;

  const pointerEvent = (type: string, clientY: number) =>
    new PointerEvent(type, { pointerId: 1, pointerType: 'touch', clientY, bubbles: true, composed: true });
  const handle = rows[2].shadowRoot!.querySelector<HTMLElement>('.drag-handle')!;
  handle.dispatchEvent(pointerEvent('pointerdown', 150));
  await queue.updateComplete;
  list.dispatchEvent(pointerEvent('pointermove', 250));
  await queue.updateComplete;
  list.dispatchEvent(pointerEvent('pointerup', 250));
  await queue.updateComplete;

  // Dragged row 2 below row 3: move down one, to position 3.
  expect(action).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ detail: { type: 'move-to-position', payload: { fromIndex: 2, toIndex: 3 } } }));

  // The tap that follows the drag must not open the play menu.
  rows[2].dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
  expect(action).toHaveBeenCalledTimes(1);
});

async function createDragList(titles: string[], selectedIndex: number) {
  const queue = document.createElement('sonos-queue-list') as QueueList;
  const store: Store = Object.create(Store.prototype);
  store.config = {
    type: 'custom:sonos-card',
    queue: { showItemControls: true, twoLineItems: true },
  };
  store.activePlayer = Object.assign(Object.create(null), { isPlaying: () => true });
  queue.store = store;
  queue.displayItems = titles.map((title) => ({ title, media_content_id: title, media_content_type: 'music' }));
  queue.selectedIndex = selectedIndex;
  const action = vi.fn();
  queue.addEventListener('queue-list-action', action);
  document.body.append(queue);
  await queue.updateComplete;
  const rows = [...queue.shadowRoot!.querySelectorAll<LitElement>('sonos-media-row')];
  rows.forEach((row) => (row.scrollIntoView = vi.fn()));
  await Promise.all(rows.map((row) => row.updateComplete));
  rows.forEach((row, i) => {
    row.getBoundingClientRect = () =>
      ({ top: i * 60, bottom: (i + 1) * 60, height: 60, left: 0, right: 300, width: 300, x: 0, y: i * 60, toJSON: () => ({}) }) as DOMRect;
  });
  const list = queue.shadowRoot!.querySelector<HTMLElement>('.list')!;
  const pointerEvent = (type: string, clientY: number) =>
    new PointerEvent(type, { pointerId: 1, pointerType: 'touch', clientY, bubbles: true, composed: true });
  return { queue, rows, list, action, pointerEvent };
}

async function touchDragRow(ctx: Awaited<ReturnType<typeof createDragList>>, fromRow: number, fromY: number, toY: number) {
  const handle = ctx.rows[fromRow].shadowRoot!.querySelector<HTMLElement>('.drag-handle')!;
  handle.dispatchEvent(ctx.pointerEvent('pointerdown', fromY));
  await ctx.queue.updateComplete;
  ctx.list.dispatchEvent(ctx.pointerEvent('pointermove', toY));
  await ctx.queue.updateComplete;
  ctx.list.dispatchEvent(ctx.pointerEvent('pointerup', toY));
  await ctx.queue.updateComplete;
}

it('shows no drag handle on played rows, so they cannot be dragged', async () => {
  const ctx = await createDragList(
    ['Amy Shark - The Biggest Dick', "Amy Shark - It's Kinda Hot", 'Amy Shark - Child of Divorce', 'Amy Shark - Our Last Fight', 'Amy Shark - Love Song'],
    2,
  );
  // Played row 0 and the current row 2 have no handle; upcoming rows
  // 3 and 4 do.
  expect(ctx.rows[0].shadowRoot!.querySelector('.drag-handle')).toBeNull();
  expect(ctx.rows[2].shadowRoot!.querySelector('.drag-handle')).toBeNull();
  expect(ctx.rows[3].shadowRoot!.querySelector('.drag-handle')).not.toBeNull();
  expect(ctx.rows[4].shadowRoot!.querySelector('.drag-handle')).not.toBeNull();
  expect(ctx.action).not.toHaveBeenCalled();
});

it('lands an upcoming song dragged down at the place it was dropped', async () => {
  const ctx = await createDragList(
    [
      'Amy Shark - The Biggest Dick',
      "Amy Shark - It's Kinda Hot",
      'Amy Shark - Child of Divorce',
      'Amy Shark - Our Last Fight',
      'Amy Shark - Love Song',
      'Amy Shark - Adore',
    ],
    1,
  );
  // Drag upcoming row 2 down to before row 4: it must land immediately
  // before row 4, at index 3.
  await touchDragRow(ctx, 2, 150, 260);
  expect(ctx.action).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ detail: { type: 'move-to-position', payload: { fromIndex: 2, toIndex: 3 } } }));
});

it('scrolls the list while a touch drag is held near the bottom edge', async () => {
  const queue = document.createElement('sonos-queue-list') as QueueList;
  const store: Store = Object.create(Store.prototype);
  store.config = {
    type: 'custom:sonos-card',
    queue: { showItemControls: true, twoLineItems: true },
  };
  store.activePlayer = Object.assign(Object.create(null), { isPlaying: () => true });
  queue.store = store;
  queue.displayItems = ['Amy Shark - The Biggest Dick', "Amy Shark - It's Kinda Hot", 'Amy Shark - Child of Divorce', 'Amy Shark - Our Last Fight'].map(
    (title) => ({ title, media_content_id: title, media_content_type: 'music' }),
  );
  queue.selectedIndex = 1;
  const action = vi.fn();
  queue.addEventListener('queue-list-action', action);
  document.body.append(queue);
  await queue.updateComplete;

  const rows = [...queue.shadowRoot!.querySelectorAll<LitElement>('sonos-media-row')];
  rows.forEach((row) => (row.scrollIntoView = vi.fn()));
  await Promise.all(rows.map((row) => row.updateComplete));
  rows.forEach((row, i) => {
    row.getBoundingClientRect = () =>
      ({ top: i * 60, bottom: (i + 1) * 60, height: 60, left: 0, right: 300, width: 300, x: 0, y: i * 60, toJSON: () => ({}) }) as DOMRect;
  });
  const list = queue.shadowRoot!.querySelector<HTMLElement>('.list')!;
  list.getBoundingClientRect = () => ({ top: 0, bottom: 300, height: 300, left: 0, right: 300, width: 300, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
  list.scrollTop = 0;

  const pointerEvent = (type: string, clientY: number) =>
    new PointerEvent(type, { pointerId: 1, pointerType: 'touch', clientY, bubbles: true, composed: true });
  const handle = rows[2].shadowRoot!.querySelector<HTMLElement>('.drag-handle')!;
  handle.dispatchEvent(pointerEvent('pointerdown', 150));
  await queue.updateComplete;
  list.dispatchEvent(pointerEvent('pointermove', 290));
  await new Promise((r) => setTimeout(r, 50));
  expect(list.scrollTop).toBeGreaterThan(0);

  // The dragged row follows the finger as the list scrolls: its offset is
  // the finger movement plus the scroll distance, not just the finger.
  // The scroll loop runs on animation frames, so poll until the row's
  // transform has caught up instead of assuming one fixed wait is enough.
  let offset = 140;
  for (let i = 0; i < 20 && offset <= 140; i++) {
    await new Promise((r) => setTimeout(r, 25));
    await queue.updateComplete;
    await rows[2].updateComplete;
    // The drag offset is on the row's inner frame, not the host
    // element (the virtualizer positions the host with a transform).
    const transform = rows[2].shadowRoot!.querySelector<HTMLElement>('.row-frame')!.style.transform;
    offset = Number(/translateY\((-?[\d.]+)px\)/.exec(transform)?.[1] ?? 140);
  }
  expect(offset).toBeGreaterThan(140);

  list.dispatchEvent(pointerEvent('pointerup', 290));
  await queue.updateComplete;
  await new Promise((r) => setTimeout(r, 50));
  const scrollAfterDrop = list.scrollTop;
  await new Promise((r) => setTimeout(r, 50));
  expect(list.scrollTop).toBe(scrollAfterDrop);
});

it('scrolls only the list container to the current song, never the dashboard around it', async () => {
  const queue = document.createElement('sonos-queue-list') as QueueList;
  const store: Store = Object.create(Store.prototype);
  store.config = {
    type: 'custom:sonos-card',
    queue: { showItemControls: true, twoLineItems: true },
  };
  store.activePlayer = Object.assign(Object.create(null), { isPlaying: () => true });
  queue.store = store;
  queue.displayItems = ['Amy Shark - The Biggest Dick', "Amy Shark - It's Kinda Hot", 'Amy Shark - Child of Divorce', 'Amy Shark - Our Last Fight'].map(
    (title) => ({ title, media_content_id: title, media_content_type: 'music' }),
  );
  queue.selectedIndex = 1;
  document.body.append(queue);
  await queue.updateComplete;

  const rows = [...queue.shadowRoot!.querySelectorAll<LitElement>('sonos-media-row')];
  rows.forEach((row) => (row.scrollIntoView = vi.fn()));
  await Promise.all(rows.map((row) => row.updateComplete));
  const container = queue.shadowRoot!.querySelector<HTMLElement>('.list')!;
  const stubRect = (el: HTMLElement, top: number, bottom: number) => {
    el.getBoundingClientRect = () => ({ top, bottom, left: 0, right: 100, width: 100, height: bottom - top, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
  };
  stubRect(container, 100, 400);
  stubRect(rows[2], 300, 356);
  container.scrollTop = 50;
  container.scrollTo = vi.fn();

  // scrollToItem puts the row at the top of the list by scrolling the
  // list container only. A row scrollIntoView would also scroll the
  // dashboard around the card (maxi-media-player #211).
  queue.scrollToItem(2);
  expect(container.scrollTo).toHaveBeenCalledWith({ top: 250, behavior: 'smooth' });
  expect(rows[2].scrollIntoView).not.toHaveBeenCalled();

  // When another row becomes the current one (track change), the list
  // scrolls its container the same way.
  (container.scrollTo as ReturnType<typeof vi.fn>).mockClear();
  queue.selectedIndex = 2;
  await queue.updateComplete;
  await new Promise((r) => requestAnimationFrame(r));
  expect(container.scrollTo).toHaveBeenCalledWith({ top: 250, behavior: 'smooth' });
  expect(rows[2].scrollIntoView).not.toHaveBeenCalled();

  // A search highlight jump scrolls the container too.
  (container.scrollTo as ReturnType<typeof vi.fn>).mockClear();
  queue.searchHighlightIndex = 2;
  await queue.updateComplete;
  await new Promise((r) => requestAnimationFrame(r));
  expect(container.scrollTo).toHaveBeenCalledWith({ top: 250, behavior: 'smooth' });
  expect(rows[2].scrollIntoView).not.toHaveBeenCalled();
});

it('does not scroll rows into view while a drag is running', async () => {
  const queue = document.createElement('sonos-queue-list') as QueueList;
  const store: Store = Object.create(Store.prototype);
  store.config = {
    type: 'custom:sonos-card',
    queue: { showItemControls: true, twoLineItems: true },
  };
  store.activePlayer = Object.assign(Object.create(null), { isPlaying: () => true });
  queue.store = store;
  queue.displayItems = ['Amy Shark - The Biggest Dick', "Amy Shark - It's Kinda Hot", 'Amy Shark - Child of Divorce', 'Amy Shark - Our Last Fight'].map(
    (title) => ({ title, media_content_id: title, media_content_type: 'music' }),
  );
  queue.selectedIndex = 1;
  document.body.append(queue);
  await queue.updateComplete;

  const rows = [...queue.shadowRoot!.querySelectorAll<LitElement>('sonos-media-row')];
  rows.forEach((row) => (row.scrollIntoView = vi.fn()));
  await Promise.all(rows.map((row) => row.updateComplete));

  const container = queue.shadowRoot!.querySelector<HTMLElement>('.list')!;
  container.scrollTo = vi.fn();
  queue.suppressScrollToSelected = true;
  await queue.updateComplete;
  queue.selectedIndex = 2;
  await queue.updateComplete;
  await Promise.all(rows.map((row) => row.updateComplete));
  await new Promise((r) => setTimeout(r, 10));
  expect(container.scrollTo).not.toHaveBeenCalled();
  expect(rows[2].scrollIntoView).not.toHaveBeenCalled();
});

it('disables all row controls while an operation is running', async () => {
  const queue = document.createElement('sonos-queue-list') as QueueList;
  const store: Store = Object.create(Store.prototype);
  store.config = {
    type: 'custom:sonos-card',
    queue: { showItemControls: true, twoLineItems: true },
  };
  store.activePlayer = Object.assign(Object.create(null), { isPlaying: () => true });
  queue.store = store;
  queue.displayItems = ['Amy Shark - The Biggest Dick', "Amy Shark - It's Kinda Hot", 'Amy Shark - Child of Divorce', 'Amy Shark - Our Last Fight'].map(
    (title) => ({ title, media_content_id: title, media_content_type: 'music' }),
  );
  queue.selectedIndex = 1;
  queue.operationRunning = true;
  const action = vi.fn();
  queue.addEventListener('queue-list-action', action);
  document.body.append(queue);
  await queue.updateComplete;

  const rows = [...queue.shadowRoot!.querySelectorAll<LitElement>('sonos-media-row')];
  rows.forEach((row) => (row.scrollIntoView = vi.fn()));
  await Promise.all(rows.map((row) => row.updateComplete));

  // The drag handle stays in place on every upcoming row while an
  // operation runs (removing it shifted the rows and made the list
  // jump); it is only dimmed and inert until the operation finishes.
  // Played rows and the current row have no handle at all.
  expect(rows[0].shadowRoot!.querySelector('.drag-handle')).toBeNull();
  expect(rows[1].shadowRoot!.querySelector('.drag-handle')).toBeNull();
  [rows[2], rows[3]].forEach((row) => {
    const handle = row.shadowRoot!.querySelector('.drag-handle');
    expect(handle).not.toBeNull();
    expect(handle!.classList.contains('disabled')).toBe(true);
  });
  // A drag cannot start from the handle while an operation runs.
  const dragStart = vi.fn();
  rows[2].addEventListener('pointer-drag-start', dragStart);
  rows[2]
    .shadowRoot!.querySelector<HTMLElement>('.drag-handle')!
    .dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, pointerType: 'touch', bubbles: true, composed: true }));
  expect(dragStart).not.toHaveBeenCalled();
  // Play next and delete are disabled on upcoming rows.
  const controls = [...rows[2].shadowRoot!.querySelectorAll<HTMLElement>('.item-control')];
  expect(controls.length).toBe(2);
  controls.forEach((c) => expect(c.hasAttribute('disabled')).toBe(true));
  // Tapping a row does nothing while an operation runs.
  rows[2].dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
  expect(action).not.toHaveBeenCalled();
});

it('disables the fallback Play next button while an operation is running', async () => {
  const queue = document.createElement('sonos-queue-list') as QueueList;
  const store: Store = Object.create(Store.prototype);
  store.config = { type: 'custom:sonos-card', queue: { showItemControls: false, twoLineItems: true } };
  store.activePlayer = Object.assign(Object.create(null), { isPlaying: () => true });
  queue.store = store;
  queue.displayItems = ['Played', 'Current', 'Next', 'Later'].map((title) => ({ title, media_content_id: title, media_content_type: 'music' }));
  queue.selectedIndex = 1;
  queue.showQueueButton = true;
  queue.operationRunning = true;
  const action = vi.fn();
  queue.addEventListener('queue-list-action', action);
  document.body.append(queue);
  await queue.updateComplete;
  const rows = [...queue.shadowRoot!.querySelectorAll<LitElement>('sonos-media-row')];
  rows.forEach((row) => (row.scrollIntoView = vi.fn()));
  await Promise.all(rows.map((row) => row.updateComplete));
  const fallback = rows[3].shadowRoot!.querySelector<HTMLElement>('.queue-btn')!;
  expect(fallback.hasAttribute('disabled')).toBe(true);
  fallback.click();
  expect(action).not.toHaveBeenCalled();
});

it('makes the drag handle keyboard reorderable within bounds', async () => {
  const ctx = await createDragList(['Played', 'Current', 'Next', 'Later', 'Last'], 1);
  const handle = (row: number) => ctx.rows[row].shadowRoot!.querySelector<HTMLElement>('.drag-handle')!;
  // Native HTML5 drag stays off: it never initiated from the handle
  // inside Home Assistant, so mouse drags use the pointer path too.
  expect(handle(2).draggable).toBe(false);
  expect(handle(2).getAttribute('tabindex')).toBe('0');
  // Next song cannot move above its position; last song cannot move down.
  handle(2).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, composed: true, cancelable: true }));
  handle(4).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true }));
  expect(ctx.action).not.toHaveBeenCalled();
  handle(3).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, composed: true, cancelable: true }));
  expect(ctx.action).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ detail: { type: 'move-to-position', payload: { fromIndex: 3, toIndex: 2 } } }));
  ctx.action.mockClear();
  handle(3).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true }));
  expect(ctx.action).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ detail: { type: 'move-to-position', payload: { fromIndex: 3, toIndex: 4 } } }));
});

it('moves a row with a mouse drag from the handle and suppresses the click that follows', async () => {
  const ctx = await createDragList(['Played', 'Current', 'Next', 'Later', 'Last'], 1);
  const mouseEvent = (type: string, clientY: number) => new PointerEvent(type, { pointerId: 1, pointerType: 'mouse', clientY, bubbles: true, composed: true });
  const handle = ctx.rows[2].shadowRoot!.querySelector<HTMLElement>('.drag-handle')!;
  handle.dispatchEvent(mouseEvent('pointerdown', 150));
  await ctx.queue.updateComplete;
  ctx.list.dispatchEvent(mouseEvent('pointermove', 250));
  await ctx.queue.updateComplete;
  ctx.list.dispatchEvent(mouseEvent('pointerup', 250));
  await ctx.queue.updateComplete;
  // Dragged row 2 below row 3: move down one, to position 3.
  expect(ctx.action).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ detail: { type: 'move-to-position', payload: { fromIndex: 2, toIndex: 3 } } }));
  // The click that follows the drag must not open the play menu.
  ctx.rows[2].dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
  expect(ctx.action).toHaveBeenCalledTimes(1);
});

it('cancels a mouse drag with Escape without moving the row', async () => {
  const ctx = await createDragList(['Played', 'Current', 'Next', 'Later', 'Last'], 1);
  const mouseEvent = (type: string, clientY: number) => new PointerEvent(type, { pointerId: 1, pointerType: 'mouse', clientY, bubbles: true, composed: true });
  const handle = ctx.rows[2].shadowRoot!.querySelector<HTMLElement>('.drag-handle')!;
  handle.dispatchEvent(mouseEvent('pointerdown', 150));
  await ctx.queue.updateComplete;
  ctx.list.dispatchEvent(mouseEvent('pointermove', 250));
  await ctx.queue.updateComplete;
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await ctx.queue.updateComplete;
  ctx.list.dispatchEvent(mouseEvent('pointerup', 250));
  await ctx.queue.updateComplete;
  expect(ctx.action).not.toHaveBeenCalled();
});

it('clears drag and auto-scroll state when disconnected', async () => {
  const ctx = await createDragList(['Played', 'Current', 'Next', 'Later'], 1);
  const handle = ctx.rows[2].shadowRoot!.querySelector<HTMLElement>('.drag-handle')!;
  handle.dispatchEvent(ctx.pointerEvent('pointerdown', 150));
  await ctx.queue.updateComplete;
  const internals = ctx.queue as unknown as { draggedIndex: number | null; pointerDragging: boolean; autoScrollRaf: number };
  expect(internals.draggedIndex).toBe(2);
  ctx.queue.remove();
  expect(internals.draggedIndex).toBeNull();
  expect(internals.pointerDragging).toBe(false);
  expect(internals.autoScrollRaf).toBe(0);
});

it('shows no drag handles when there is no current queue item', async () => {
  const ctx = await createDragList(['Played', 'Current', 'Next', 'Later'], -1);
  // Without a current item (for example a radio source) a move cannot
  // be planned, so no row gets a handle that would do nothing.
  ctx.rows.forEach((row) => {
    expect(row.shadowRoot!.querySelector('.drag-handle')).toBeNull();
  });
});

it('ignores a second pointer during a drag', async () => {
  const ctx = await createDragList(['Played', 'Current', 'Next', 'Later', 'Last'], 1);
  const handle = ctx.rows[2].shadowRoot!.querySelector<HTMLElement>('.drag-handle')!;
  handle.dispatchEvent(ctx.pointerEvent('pointerdown', 150));
  await ctx.queue.updateComplete;
  const other = (type: string, clientY: number) => new PointerEvent(type, { pointerId: 2, pointerType: 'touch', clientY, bubbles: true, composed: true });
  // The second finger neither steers nor ends the first finger's drag.
  ctx.list.dispatchEvent(other('pointermove', 250));
  ctx.list.dispatchEvent(other('pointerup', 250));
  await ctx.queue.updateComplete;
  expect(ctx.action).not.toHaveBeenCalled();
  ctx.list.dispatchEvent(ctx.pointerEvent('pointermove', 250));
  await ctx.queue.updateComplete;
  ctx.list.dispatchEvent(ctx.pointerEvent('pointerup', 250));
  await ctx.queue.updateComplete;
  expect(ctx.action).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ detail: { type: 'move-to-position', payload: { fromIndex: 2, toIndex: 3 } } }));
});

it('keeps keyboard focus on the moved song after the operation settles', async () => {
  const ctx = await createDragList(['Played', 'Current', 'Next', 'Later', 'Last'], 1);
  const handle = (row: number) => ctx.rows[row].shadowRoot!.querySelector<HTMLElement>('.drag-handle')!;
  handle(3).focus();
  handle(3).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true }));
  expect(ctx.action).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ detail: { type: 'move-to-position', payload: { fromIndex: 3, toIndex: 4 } } }));
  // The parent runs the move, then shows the reconciled order with the
  // controls enabled again. Rows are reused by position, so focus must
  // be restored to the moved song's new row explicitly.
  ctx.queue.operationRunning = true;
  await ctx.queue.updateComplete;
  const items = [...ctx.queue.displayItems];
  [items[3], items[4]] = [items[4], items[3]];
  ctx.queue.displayItems = items;
  ctx.queue.operationRunning = false;
  await ctx.queue.updateComplete;
  const rows = [...ctx.queue.shadowRoot!.querySelectorAll<LitElement>('sonos-media-row')];
  await Promise.all(rows.map((row) => row.updateComplete));
  expect(ctx.queue.shadowRoot!.activeElement).toBe(rows[4]);
  expect(rows[4].shadowRoot!.activeElement?.classList.contains('drag-handle')).toBe(true);
});

it('waits a frame before the initial scroll so row heights exist, and retries a failed scroll when items arrive', async () => {
  const queue = document.createElement('sonos-queue-list') as QueueList;
  const store: Store = Object.create(Store.prototype);
  store.config = { type: 'custom:sonos-card', queue: { showItemControls: true, twoLineItems: true } };
  store.activePlayer = Object.assign(Object.create(null), { isPlaying: () => true });
  queue.store = store;
  const items = (count: number) =>
    Array.from({ length: count }, (_, i) => ({ title: `Artist - Song ${i}`, media_content_id: `id-${i}`, media_content_type: 'music' }));
  queue.displayItems = items(4);
  queue.selectedIndex = 1;
  const scrollTo = vi.fn();
  HTMLElement.prototype.scrollTo = scrollTo;
  document.body.append(queue);
  await queue.updateComplete;
  // Not measured yet: the rows have not established their height.
  expect(scrollTo).not.toHaveBeenCalled();
  await new Promise((r) => requestAnimationFrame(r));
  expect(scrollTo).toHaveBeenCalled();

  // The selection moves past the fetched items (position updated
  // before the queue fetch finished): the scroll fails and must be
  // retried when the items arrive, not recorded as done.
  scrollTo.mockClear();
  queue.selectedIndex = 10;
  await queue.updateComplete;
  await new Promise((r) => requestAnimationFrame(r));
  expect(scrollTo).not.toHaveBeenCalled();
  queue.displayItems = items(11);
  await queue.updateComplete;
  await new Promise((r) => requestAnimationFrame(r));
  expect(scrollTo).toHaveBeenCalled();
  delete (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo;
});

async function createScrollList(itemCount: number, selectedIndex: number) {
  const queue = document.createElement('sonos-queue-list') as QueueList;
  const store: Store = Object.create(Store.prototype);
  store.config = { type: 'custom:sonos-card', queue: { showItemControls: true, twoLineItems: true } };
  store.activePlayer = Object.assign(Object.create(null), { isPlaying: () => true });
  queue.store = store;
  const items = Array.from({ length: itemCount }, (_, i) => ({
    title: `Artist - Song ${i}`,
    media_content_id: `id-${i}`,
    media_content_type: 'music',
  }));
  queue.displayItems = items;
  queue.selectedIndex = selectedIndex;
  const scrollTo = vi.fn();
  HTMLElement.prototype.scrollTo = scrollTo;
  return { queue, items, scrollTo };
}

const nextFrame = () => new Promise((r) => requestAnimationFrame(r));

// Give every row a distinct position so a scroll's target is visible
// in the scrollTo call: row i sits at top i * 60 in a container at 0.
function stubRowRects(queue: QueueList) {
  const container = queue.shadowRoot!.querySelector<HTMLElement>('.list')!;
  container.getBoundingClientRect = () => ({ top: 0, bottom: 600, left: 0, right: 100, width: 100, height: 600, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
  container.scrollTop = 0;
  [...queue.shadowRoot!.querySelectorAll<HTMLElement>('sonos-media-row')].forEach((row, i) => {
    row.getBoundingClientRect = () =>
      ({ top: i * 60, bottom: i * 60 + 60, left: 0, right: 100, width: 100, height: 60, x: 0, y: i * 60, toJSON: () => ({}) }) as DOMRect;
  });
}

it('reveals a selection that changed while loading once loading finishes', async () => {
  const { queue, items, scrollTo } = await createScrollList(6, 1);
  document.body.append(queue);
  await queue.updateComplete;
  stubRowRects(queue);
  await nextFrame();
  expect(scrollTo).toHaveBeenCalledWith({ top: 60, behavior: 'smooth' });

  // Switching Music Assistant players: the new current track arrives
  // while the queue is still loading, and afterwards only loading
  // and the items change. The previous track's scroll must not count
  // for the new selection, or it is never revealed.
  scrollTo.mockClear();
  queue.loading = true;
  await queue.updateComplete;
  queue.selectedIndex = 3;
  await queue.updateComplete;
  await nextFrame();
  expect(scrollTo).not.toHaveBeenCalled();
  queue.loading = false;
  queue.displayItems = [...items];
  await queue.updateComplete;
  stubRowRects(queue);
  await nextFrame();
  expect(scrollTo).toHaveBeenCalledWith({ top: 180, behavior: 'smooth' });

  // A selection change under drag suppression stays suppressed: no
  // scroll then, and no delayed scroll on a later refresh either.
  scrollTo.mockClear();
  queue.suppressScrollToSelected = true;
  await queue.updateComplete;
  queue.selectedIndex = 4;
  await queue.updateComplete;
  await nextFrame();
  expect(scrollTo).not.toHaveBeenCalled();
  queue.suppressScrollToSelected = false;
  queue.displayItems = [...items];
  await queue.updateComplete;
  await nextFrame();
  expect(scrollTo).not.toHaveBeenCalled();
  delete (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo;
});

it('re-scrolls the highlighted row when turning off show only matches moves it', async () => {
  const { queue, items, scrollTo } = await createScrollList(8, 1);
  queue.shownIndices = [0, 2, 4, 6];
  queue.displayItems = queue.shownIndices.map((i) => items[i]);
  queue.searchHighlightIndex = 4;
  document.body.append(queue);
  await queue.updateComplete;
  stubRowRects(queue);
  await nextFrame();
  expect(scrollTo).toHaveBeenCalledWith({ top: 120, behavior: 'smooth' });

  // Turning filtering off moves the highlighted row from displayed
  // position 2 to 4 without changing the highlight or selection
  // index; it must be scrolled back into view.
  scrollTo.mockClear();
  queue.shownIndices = [];
  queue.displayItems = items;
  await queue.updateComplete;
  stubRowRects(queue);
  await nextFrame();
  expect(scrollTo).toHaveBeenCalledWith({ top: 240, behavior: 'smooth' });

  // An ordinary queue refresh (fresh arrays, same positions) must
  // not scroll again.
  scrollTo.mockClear();
  queue.shownIndices = [];
  queue.displayItems = [...items];
  await queue.updateComplete;
  await nextFrame();
  expect(scrollTo).not.toHaveBeenCalled();
  delete (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo;
});

it('re-scrolls the current row when turning off show only matches moves it and nothing is highlighted', async () => {
  const { queue, items, scrollTo } = await createScrollList(8, 3);
  queue.shownIndices = [1, 3, 5];
  queue.displayItems = queue.shownIndices.map((i) => items[i]);
  document.body.append(queue);
  await queue.updateComplete;
  stubRowRects(queue);
  await nextFrame();
  expect(scrollTo).toHaveBeenCalledWith({ top: 60, behavior: 'smooth' });

  scrollTo.mockClear();
  queue.shownIndices = [];
  queue.displayItems = items;
  await queue.updateComplete;
  stubRowRects(queue);
  await nextFrame();
  expect(scrollTo).toHaveBeenCalledWith({ top: 180, behavior: 'smooth' });

  scrollTo.mockClear();
  queue.shownIndices = [];
  queue.displayItems = [...items];
  await queue.updateComplete;
  await nextFrame();
  expect(scrollTo).not.toHaveBeenCalled();
  delete (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo;
});

it('does not yank back to the playing track after the initial scroll went to a search highlight', async () => {
  const { queue, items, scrollTo } = await createScrollList(8, 1);
  // Restoring a saved queue search: the highlight arrives together
  // with the initial selection, and the highlight scroll wins.
  queue.searchHighlightIndex = 5;
  document.body.append(queue);
  await queue.updateComplete;
  stubRowRects(queue);
  await nextFrame();
  expect(scrollTo).toHaveBeenCalledTimes(1);
  expect(scrollTo).toHaveBeenCalledWith({ top: 300, behavior: 'smooth' });

  // The next queue refresh with the same selection must not scroll
  // back to the playing track and lose the search position.
  scrollTo.mockClear();
  queue.displayItems = [...items];
  await queue.updateComplete;
  await nextFrame();
  expect(scrollTo).not.toHaveBeenCalled();
  delete (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo;
});
