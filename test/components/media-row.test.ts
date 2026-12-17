import { LitElement } from 'lit';
import { afterEach, expect, it, vi } from 'vitest';
import '../../src/sections/queue/queue-list';
import { QueueList } from '../../src/sections/queue/queue-list';
import Store from '../../src/model/store';

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

it('keeps queue activation separate from the Play next control and exposes the current track', async () => {
  const queue = document.createElement('sonos-queue-list') as QueueList;
  const store: Store = Object.create(Store.prototype);
  store.config = { type: 'custom:sonos-card', queue: { selectedItemBackgroundColor: 'red' } };
  store.activePlayer = Object.assign(Object.create(null), { isPlaying: () => true });
  queue.store = store;
  queue.displayItems = ['Current track', 'Up next', 'Third track'].map((title) => ({
    title,
    media_content_id: title,
    media_content_type: 'music',
  }));
  queue.selectedIndex = 0;
  queue.showQueueButton = true;
  const action = vi.fn();
  queue.addEventListener('queue-list-action', action);
  document.body.append(queue);
  await queue.updateComplete;

  const rows = [...queue.shadowRoot!.querySelectorAll<LitElement>('ha-list-base sonos-media-row')];
  rows[0].scrollIntoView = vi.fn();
  await Promise.all(rows.map((row) => row.updateComplete));
  const current = rows[0].shadowRoot!;
  expect(current.querySelector('ha-list-item-button')?.getAttribute('aria-current')).toBe('true');
  expect(current.querySelector<HTMLElement>('.row-frame')?.style.backgroundColor).toBe('red');
  expect(current.querySelector('sonos-playing-bars')?.hasAttribute('hidden')).toBe(false);
  expect(current.querySelector('ha-list-item-button sonos-icon-button')).toBeNull();

  const third = rows[2].shadowRoot!;
  const playNext = third.querySelector<HTMLElement>('sonos-icon-button')!;
  const list = queue.shadowRoot!.querySelector('ha-list-base')!;
  const onListKeyDown = vi.fn();
  list.addEventListener('keydown', onListKeyDown);
  for (const key of ['Enter', ' ']) {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true });
    expect(playNext.dispatchEvent(event)).toBe(true);
  }
  expect(onListKeyDown).not.toHaveBeenCalled();
  third.querySelector('ha-list-item-button')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true }));
  expect(onListKeyDown).toHaveBeenCalledOnce();

  playNext.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
  expect(action).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ detail: { type: 'queue-item', payload: { realIndex: 2 } } }));
  action.mockClear();
  third.querySelector<HTMLElement>('ha-list-item-button')!.click();
  expect(action).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ detail: { type: 'item-click', payload: { displayIndex: 2 } } }));
});

it('sets row sizing variables on the list item button itself, not an ancestor', () => {
  const MediaRow = customElements.get('sonos-media-row') as typeof LitElement;
  const cssText = (MediaRow.styles as { cssText: string }[]).map((style) => style.cssText).join('\n');
  const buttonRule = cssText.match(/ha-list-item-button\s*\{[^}]*\}/)?.[0] ?? '';
  expect(buttonRule).toContain('--ha-row-item-min-height: var(--row-height, 1.8rem)');
  expect(buttonRule).toContain('--ha-row-item-padding-block: 0');
  const frameRule = cssText.match(/\.row-frame\s*\{[^}]*\}/)?.[0] ?? '';
  expect(frameRule).not.toContain('--ha-row-item-min-height');
  const partRule = cssText.match(/ha-list-item-button::part\(base\)\s*\{[^}]*\}/)?.[0] ?? '';
  expect(partRule).toContain('min-height: var(--ha-row-item-min-height)');
  expect(partRule).toContain('padding-block: 0');
  // Hover is carried by the full-width row frame, not the list
  // button's ripple, which stopped before the row controls.
  expect(cssText.match(/\.row-frame:hover\s*\{[^}]*\}/)?.[0] ?? '').toContain('background:');
  expect(cssText).toContain('--ha-ripple-hover-opacity: 0');
});

it('greys out already-played queue items', async () => {
  const queue = document.createElement('sonos-queue-list') as QueueList;
  const store: Store = Object.create(Store.prototype);
  store.config = { type: 'custom:sonos-card' };
  store.activePlayer = Object.assign(Object.create(null), { isPlaying: () => true });
  queue.store = store;
  queue.displayItems = ['Played track', 'Current track', 'Up next'].map((title) => ({
    title,
    media_content_id: title,
    media_content_type: 'music',
  }));
  queue.selectedIndex = 1;
  document.body.append(queue);
  await queue.updateComplete;
  const rows = [...queue.shadowRoot!.querySelectorAll<LitElement>('ha-list-base sonos-media-row')];
  await Promise.all(rows.map((row) => row.updateComplete));
  const frames = rows.map((row) => row.shadowRoot!.querySelector('.row-frame')!);
  expect(frames[0].classList.contains('played')).toBe(true);
  expect(frames[1].classList.contains('played')).toBe(false);
  expect(frames[2].classList.contains('played')).toBe(false);
});
