// Scroll a child into view by moving only the given container.
//
// Element.scrollIntoView() scrolls every scrollable ancestor, so a
// queue row scrolling itself into view also scrolled the whole Home
// Assistant dashboard around the card (maxi-media-player #211: the
// dashboard jumped on every track change). Setting the container's
// own scroll position leaves everything outside the card untouched.
export function scrollContainerToChild(
  container: HTMLElement,
  child: HTMLElement,
  block: 'start' | 'nearest' = 'start',
  behavior: ScrollBehavior = 'smooth',
): void {
  const containerRect = container.getBoundingClientRect();
  const childRect = child.getBoundingClientRect();
  let top = container.scrollTop + (childRect.top - containerRect.top);
  if (block === 'nearest') {
    if (childRect.top >= containerRect.top && childRect.bottom <= containerRect.bottom) {
      return;
    }
    if (childRect.bottom > containerRect.bottom && childRect.top >= containerRect.top) {
      top = container.scrollTop + (childRect.bottom - containerRect.bottom);
    }
  }
  top = Math.max(0, top);
  if (typeof container.scrollTo === 'function') {
    container.scrollTo({ top, behavior });
  } else {
    container.scrollTop = top;
  }
}
