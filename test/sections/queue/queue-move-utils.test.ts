import { describe, expect, it } from 'vitest';
import { applyMoveToPositionToModel, parseQueueTitle, planMoveToPositionSteps } from '../../../src/sections/queue/queue-move-utils';

describe('parseQueueTitle', () => {
  it('splits "Artist - Title" into artist and title', () => {
    expect(parseQueueTitle("Amy Shark - It's Kinda Hot")).toEqual({ artist: 'Amy Shark', title: "It's Kinda Hot" });
  });

  it('keeps a title without separator as the title', () => {
    expect(parseQueueTitle('Movies')).toEqual({ title: 'Movies', artist: '' });
  });

  it('splits on the first separator only', () => {
    expect(parseQueueTitle('A - B - C')).toEqual({ artist: 'A', title: 'B - C' });
  });
});

describe('move to position in the queue model', () => {
  const queue = ['C', 'A', 'B', 'X', 'D'];

  it('moves an item up to an earlier position', () => {
    expect(applyMoveToPositionToModel(queue, 3, 2, 0)).toEqual(['C', 'A', 'X', 'B', 'D']);
    expect(applyMoveToPositionToModel(queue, 4, 1, 0)).toEqual(['C', 'D', 'A', 'B', 'X']);
  });

  it('moves an item down to a later position', () => {
    expect(applyMoveToPositionToModel(queue, 2, 3, 0)).toEqual(['C', 'A', 'X', 'B', 'D']);
    expect(applyMoveToPositionToModel(queue, 2, 4, 0)).toEqual(['C', 'A', 'X', 'D', 'B']);
  });

  it('does nothing for a no-op or a target at/before the current item', () => {
    expect(applyMoveToPositionToModel(queue, 2, 2, 0)).toEqual(queue);
    expect(applyMoveToPositionToModel(queue, 2, 0, 0)).toEqual(queue);
    expect(planMoveToPositionSteps(queue, 2, 0, 0)).toEqual([]);
  });

  it('plans the move-after-current steps in execution order', () => {
    expect(planMoveToPositionSteps(queue, 3, 2, 0)).toEqual(['X', 'A']);
    expect(planMoveToPositionSteps(queue, 2, 4, 0)).toEqual(['D', 'X', 'A']);
  });

  it('brings a played item back right after the current one', () => {
    const played = ['P1', 'P2', 'C', 'A', 'B'];
    expect(applyMoveToPositionToModel(played, 0, 2, 2)).toEqual(['P2', 'C', 'P1', 'A', 'B']);
  });

  it('plans a played item back with a single step, never a duplicate move', () => {
    const played = ['P1', 'P2', 'C', 'A', 'B'];
    // Regression: the model used to place a played item one slot too late,
    // so the planner emitted the same item twice and the service enqueued
    // it twice (the song was added twice in the real queue).
    expect(planMoveToPositionSteps(played, 0, 2, 2)).toEqual(['P1']);
    expect(planMoveToPositionSteps(played, 0, 4, 2)).toEqual(['P1', 'B', 'A']);
  });

  it('drops a played item further down the upcoming queue', () => {
    const played = ['P1', 'P2', 'C', 'A', 'B'];
    expect(applyMoveToPositionToModel(played, 0, 4, 2)).toEqual(['P2', 'C', 'A', 'B', 'P1']);
  });
});
