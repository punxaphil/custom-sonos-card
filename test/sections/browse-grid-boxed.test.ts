import { html, render } from 'lit';
import { expect, it } from 'vitest';
import { renderMediaGridCard } from '../../src/sections/media-browser/utils';
import type { MediaPlayerItem } from '../../src/types';

const item = { title: 'Album', media_content_id: 'a1', media_content_type: 'album' } as MediaPlayerItem;

function renderCard(boxed?: boolean) {
  const container = document.createElement('div');
  render(renderMediaGridCard({ item, boxed, onClick: () => undefined, thumbnailContent: html`<div class="image"></div>` }), container);
  return container.querySelector('.child')!;
}

it('marks two-line/provider grid items as boxed like the search grid', () => {
  expect(renderCard(true).classList.contains('boxed')).toBe(true);
});

it('leaves single-line grid items unboxed', () => {
  expect(renderCard().classList.contains('boxed')).toBe(false);
  expect(renderCard(false).classList.contains('boxed')).toBe(false);
});
