import { expect, it, vi } from 'vitest';
import { scrollContainerToChild } from '../../src/utils/scroll-utils';

function stubRect(el: HTMLElement, top: number, bottom: number) {
  el.getBoundingClientRect = () => ({ top, bottom, left: 0, right: 100, width: 100, height: bottom - top, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
}

function setup(childTop: number, childBottom: number) {
  const container = document.createElement('div');
  const child = document.createElement('div');
  stubRect(container, 100, 400);
  stubRect(child, childTop, childBottom);
  container.scrollTop = 50;
  container.scrollTo = vi.fn();
  child.scrollIntoView = vi.fn();
  return { container, child };
}

it('scrolls only the container to put the child at its top', () => {
  const { container, child } = setup(300, 356);
  scrollContainerToChild(container, child);
  // 50 (current scroll) + 200 (child is 200px below the container top).
  expect(container.scrollTo).toHaveBeenCalledWith({ top: 250, behavior: 'smooth' });
  // scrollIntoView would also scroll every ancestor, e.g. the dashboard.
  expect(child.scrollIntoView).not.toHaveBeenCalled();
});

it('nearest leaves an already visible child alone', () => {
  const { container, child } = setup(150, 206);
  scrollContainerToChild(container, child, 'nearest');
  expect(container.scrollTo).not.toHaveBeenCalled();
});

it('nearest aligns the bottom edge for a child below the container', () => {
  const { container, child } = setup(380, 436);
  scrollContainerToChild(container, child, 'nearest');
  expect(container.scrollTo).toHaveBeenCalledWith({ top: 86, behavior: 'smooth' });
});

it('nearest aligns the top edge for a child above the container', () => {
  const { container, child } = setup(20, 76);
  scrollContainerToChild(container, child, 'nearest');
  expect(container.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
});
