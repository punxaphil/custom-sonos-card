export interface ParsedQueueTitle {
  title: string;
  artist: string;
}

export function parseQueueTitle(rawTitle: string): ParsedQueueTitle {
  const separatorIndex = rawTitle.indexOf(' - ');
  if (separatorIndex <= 0) {
    return { title: rawTitle.trim(), artist: '' };
  }
  return {
    artist: rawTitle.slice(0, separatorIndex).trim(),
    title: rawTitle.slice(separatorIndex + 3).trim(),
  };
}

export function applyMoveAfterCurrentToModel<T>(items: T[], index: number, currentIndex: number): T[] {
  if (index === currentIndex + 1) {
    return [...items];
  }
  const copy = [...items];
  const [item] = copy.splice(index, 1);
  // Removing an item before the current one shifts the current item down
  // one slot, so the insert position must be computed from the position
  // the current item has after the removal, not before it. Using the
  // pre-removal index here placed the item one slot too late, which made
  // the planner emit a second move step for the same item — and the
  // service executes every step as a real enqueue, so a played item dragged
  // back into the queue was added twice.
  const currentAfterRemoval = index < currentIndex ? currentIndex - 1 : currentIndex;
  copy.splice(currentAfterRemoval + 1, 0, item);
  return copy;
}

export function planMoveToPositionSteps<T>(items: T[], fromIndex: number, toIndex: number, currentIndex: number): T[] {
  if (fromIndex === toIndex) {
    return [];
  }
  if (fromIndex > currentIndex && toIndex <= currentIndex) {
    return [];
  }
  if (fromIndex < currentIndex && toIndex < currentIndex) {
    return [];
  }
  const currentItem = items[currentIndex];
  if (!currentItem) {
    return [];
  }
  let model = [...items];
  const steps: T[] = [];
  const moveStep = (item: T) => {
    const index = model.indexOf(item);
    const current = model.indexOf(currentItem);
    if (index < 0 || current < 0) {
      return;
    }
    steps.push(item);
    model = applyMoveAfterCurrentToModel(model, index, current);
  };
  const item = items[fromIndex];
  if (!item) {
    return [];
  }
  if (fromIndex < currentIndex) {
    moveStep(item);
  }
  const from = model.indexOf(item);
  const target = toIndex;
  const current = model.indexOf(currentItem);
  if (from === target) {
    return steps;
  }
  if (target < from) {
    moveStep(item);
    // The moved item now sits right after the current one, so the items
    // that were between the current item and the target are one slot down.
    const anchors = model.slice(current + 2, target + 1).reverse();
    anchors.forEach(moveStep);
  } else {
    const anchors: T[] = [];
    for (let j = target; j > current; j--) {
      if (j !== from) {
        anchors.push(model[j]);
      }
    }
    anchors.forEach(moveStep);
  }
  return steps;
}

export function applyMoveToPositionToModel<T>(items: T[], fromIndex: number, toIndex: number, currentIndex: number): T[] {
  let model = [...items];
  const currentItem = items[currentIndex];
  for (const item of planMoveToPositionSteps(items, fromIndex, toIndex, currentIndex)) {
    const index = model.indexOf(item);
    const current = model.indexOf(currentItem);
    if (index < 0 || current < 0) {
      continue;
    }
    model = applyMoveAfterCurrentToModel(model, index, current);
  }
  return model;
}
