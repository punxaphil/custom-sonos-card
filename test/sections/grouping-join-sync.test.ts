import { afterEach, describe, expect, it, vi } from 'vitest';
import { Grouping } from '../../src/sections/grouping/grouping-section';
import { isGroupSynced, waitForGroupSync } from '../../src/sections/grouping/grouping-utils';
import Store from '../../src/model/store';
import { getGroupingChanges } from '../../src/utils/utils';
import { GroupingItem } from '../../src/model/grouping-item';
import MediaControlService from '../../src/services/media-control-service';
import HassService from '../../src/services/hass-service';

if (!customElements.get('sonos-grouping')) {
  customElements.define('sonos-grouping', Grouping);
}

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

function storeWithGroup(mainId: string, groupMembers: string[]): Store {
  return {
    hass: { states: { [mainId]: { entity_id: mainId, attributes: { group_members: groupMembers } } } },
  } as unknown as Store;
}

describe('isGroupSynced', () => {
  it('is synced when every expected player is a member, even with extra members the card does not know', () => {
    const store = storeWithGroup('media_player.vardagsrum', [
      'media_player.vardagsrum',
      'media_player.kontor',
      'media_player.vardagsrum_lampa',
      'media_player.badrum_nere',
    ]);
    expect(isGroupSynced(store, 'media_player.vardagsrum', ['media_player.vardagsrum', 'media_player.kontor'])).toBe(true);
  });

  it('is not synced while a removed player is still a member', () => {
    const store = storeWithGroup('media_player.vardagsrum', ['media_player.vardagsrum', 'media_player.tv']);
    expect(isGroupSynced(store, 'media_player.vardagsrum', ['media_player.vardagsrum'], ['media_player.tv'])).toBe(false);
  });

  it('counts the coordinator as a member even when group_members omits it', () => {
    const store = storeWithGroup('media_player.ma_kok', ['media_player.ma_hall']);
    expect(isGroupSynced(store, 'media_player.ma_kok', ['media_player.ma_kok', 'media_player.ma_hall'])).toBe(true);
  });

  it('waitForGroupSync resolves true once the state catches up and false on timeout', async () => {
    vi.useFakeTimers();
    let store = storeWithGroup('media_player.vardagsrum', ['media_player.vardagsrum']);
    const synced = waitForGroupSync(() => store, 'media_player.vardagsrum', ['media_player.vardagsrum', 'media_player.kok'], {
      timeout: 5000,
      pollInterval: 500,
    });
    store = storeWithGroup('media_player.vardagsrum', ['media_player.vardagsrum', 'media_player.kok', 'media_player.extra']);
    await vi.advanceTimersByTimeAsync(500);
    await expect(synced).resolves.toBe(true);

    const timedOut = waitForGroupSync(() => store, 'media_player.vardagsrum', ['media_player.missing'], {
      timeout: 1000,
      pollInterval: 500,
    });
    await vi.advanceTimersByTimeAsync(1000);
    await expect(timedOut).resolves.toBe(false);
  });
});

interface GroupingHarness {
  section: Grouping;
  join: ReturnType<typeof vi.fn>;
  unJoin: ReturnType<typeof vi.fn>;
  activatePredefinedGroup: ReturnType<typeof vi.fn>;
  notifications: string[];
  setGroupMembers: (members: string[]) => void;
}

/**
 * Active player Vardagsrum alone; the predefined group adds Kontor and Kök,
 * so apply runs join + predefined activation.
 */
function groupingHarness(
  joinImpl: () => Promise<void>,
  unJoinImpl: () => Promise<void> = async () => undefined,
  withDeselectedJoinedTv = false,
): GroupingHarness {
  const main = { id: 'media_player.vardagsrum', name: 'Vardagsrum', attributes: {}, members: [], hasMember: () => false };
  const kontor = { id: 'media_player.kontor', name: 'Kontor', attributes: {}, members: [], hasMember: () => false };
  const kok = { id: 'media_player.kok', name: 'Kök', attributes: {}, members: [], hasMember: () => false };
  const tv = { id: 'media_player.tv', name: 'TV', attributes: {}, members: [], hasMember: () => false };
  const players = withDeselectedJoinedTv ? [main, kontor, kok, tv] : [main, kontor, kok];
  const join = vi.fn(joinImpl);
  const unJoin = vi.fn(unJoinImpl);
  const activatePredefinedGroup = vi.fn(async () => undefined);
  const notifications: string[] = [];
  const hass = {
    localize: () => '',
    states: {
      'media_player.vardagsrum': {
        entity_id: 'media_player.vardagsrum',
        state: 'playing',
        attributes: { group_members: withDeselectedJoinedTv ? ['media_player.vardagsrum', 'media_player.tv'] : ['media_player.vardagsrum'] },
      },
      'media_player.tv': {
        entity_id: 'media_player.tv',
        state: 'playing',
        attributes: { group_members: ['media_player.vardagsrum', 'media_player.tv'] },
      },
    },
  };
  const section = document.createElement('sonos-grouping') as Grouping;
  section.store = {
    hass,
    config: { grouping: {} },
    activePlayer: main,
    allMediaPlayers: players,
    allGroups: [main],
    predefinedGroups: [],
    getJoinedPlayerIds: () => (withDeselectedJoinedTv ? [main.id, tv.id] : [main.id]),
    getJoinedAndNotJoinedCounts: () => ({ joinedCount: 1, notJoinedCount: 2 }),
    mediaControlService: { join, unJoin, activatePredefinedGroup },
  } as unknown as Grouping['store'];
  document.body.append(section);
  section.addEventListener('hass-notification', (e) => notifications.push((e as CustomEvent).detail.message));
  const internals = section as unknown as {
    groupingItems: unknown[];
    selectedPredefinedGroup: unknown;
  };
  internals.groupingItems = players.map((player) => ({
    player,
    isSelected: player !== tv,
    isMain: player === main,
    isModified: true,
  }));
  internals.selectedPredefinedGroup = { name: 'Inne (ej TV)', entities: players.map((player) => ({ player })) };
  return {
    section,
    join,
    unJoin,
    activatePredefinedGroup,
    notifications,
    setGroupMembers: (members: string[]) => {
      hass.states['media_player.vardagsrum'].attributes.group_members = members;
      if (!members.includes('media_player.tv')) {
        hass.states['media_player.tv'].attributes.group_members = ['media_player.tv'];
      }
    },
  };
}

describe('applyGrouping join verification', () => {
  it('finishes as soon as the group state shows the join, even while the service call hangs in HA\u2019s wait', async () => {
    vi.useFakeTimers();
    const harness = groupingHarness(() => new Promise<void>(() => undefined));
    const applied = harness.section.applyGrouping();
    harness.setGroupMembers(['media_player.vardagsrum', 'media_player.kontor', 'media_player.kok', 'media_player.vardagsrum_lampa']);
    await vi.advanceTimersByTimeAsync(500);
    await vi.advanceTimersByTimeAsync(1000);
    await applied;
    expect(harness.join).toHaveBeenCalledWith('media_player.vardagsrum', ['media_player.kontor', 'media_player.kok']);
    expect(harness.activatePredefinedGroup).toHaveBeenCalled();
    expect(harness.notifications).toEqual([]);
  });

  it('ignores the HA join timeout error when the speakers actually joined and still applies the predefined group', async () => {
    vi.useFakeTimers();
    const harness = groupingHarness(async () => {
      throw new Error('Timeout while waiting for Sonos player to join the group Vardagsrum: Vardagsrum, Kontor, Kök');
    });
    harness.setGroupMembers(['media_player.vardagsrum', 'media_player.kontor', 'media_player.kok']);
    const applied = harness.section.applyGrouping();
    await vi.advanceTimersByTimeAsync(1000);
    await applied;
    expect(harness.activatePredefinedGroup).toHaveBeenCalled();
    expect(harness.notifications).toEqual([]);
  });

  it('surfaces the error only when the group never reaches the wanted state, and still applies the predefined group', async () => {
    vi.useFakeTimers();
    const harness = groupingHarness(async () => {
      throw new Error('Timeout while waiting for Sonos player to join the group Vardagsrum: Vardagsrum, Kontor, Kök');
    });
    const applied = harness.section.applyGrouping();
    // Service call settles with the error, then the sync grace period expires
    // without Kontor/Kök ever appearing in the group.
    await vi.advanceTimersByTimeAsync(5000);
    await vi.advanceTimersByTimeAsync(1000);
    await applied;
    expect(harness.activatePredefinedGroup).toHaveBeenCalled();
    expect(harness.notifications).toEqual(['Timeout while waiting for Sonos player to join the group Vardagsrum: Vardagsrum, Kontor, Kök']);
  });
});

describe('misconfigured grouping protection', () => {
  it('dedupes duplicate players and never asks the new main player to join itself', () => {
    const item = (id: string, isSelected: boolean) => ({ player: { id }, isSelected }) as unknown as GroupingItem;
    // Active player TV is deselected, so Vardagsrum becomes the new main;
    // the config lists Vardagsrum and Kontor twice.
    const items = [
      item('media_player.tv', false),
      item('media_player.vardagsrum', true),
      item('media_player.vardagsrum', true),
      item('media_player.kontor', true),
      item('media_player.kontor', true),
    ];
    const result = getGroupingChanges(items, ['media_player.tv'], 'media_player.tv');
    expect(result).toEqual({
      unJoin: ['media_player.tv'],
      join: ['media_player.kontor'],
      newMainPlayer: 'media_player.vardagsrum',
    });
  });

  it('join service call drops duplicates and the leader, and skips an empty join', async () => {
    const callMediaService = vi.fn(async () => undefined);
    const service = new MediaControlService({ callMediaService } as unknown as HassService, { type: 'custom:sonos-card' });
    await service.join('media_player.vardagsrum', ['media_player.vardagsrum', 'media_player.kontor', 'media_player.kontor', 'media_player.kok']);
    expect(callMediaService).toHaveBeenCalledExactlyOnceWith(
      'join',
      { entity_id: 'media_player.vardagsrum', group_members: ['media_player.kontor', 'media_player.kok'] },
      { notifyOnError: false, skipLoader: true },
    );
    await service.join('media_player.vardagsrum', ['media_player.vardagsrum']);
    expect(callMediaService).toHaveBeenCalledOnce();
  });

  it('duplicate expected ids do not block sync', () => {
    const store = storeWithGroup('media_player.vardagsrum', ['media_player.vardagsrum', 'media_player.kontor']);
    expect(isGroupSynced(store, 'media_player.vardagsrum', ['media_player.vardagsrum', 'media_player.vardagsrum', 'media_player.kontor'])).toBe(true);
  });
});

describe('unjoin verification', () => {
  it('is not fooled by removed players being absent from the destination while still grouped together', async () => {
    const { isUnjoined } = await import('../../src/sections/grouping/grouping-utils');
    const store = {
      hass: {
        states: {
          'media_player.a': { entity_id: 'media_player.a', state: 'playing', attributes: { group_members: ['media_player.a', 'media_player.b'] } },
          'media_player.b': { entity_id: 'media_player.b', state: 'playing', attributes: { group_members: ['media_player.a', 'media_player.b'] } },
          'media_player.c': { entity_id: 'media_player.c', state: 'playing', attributes: { group_members: ['media_player.c'] } },
        },
      },
    } as unknown as Store;
    expect(isUnjoined(store, ['media_player.a', 'media_player.b'])).toBe(false);
    expect(isUnjoined(store, ['media_player.c'])).toBe(true);
    expect(isUnjoined(store, ['media_player.unknown'])).toBe(true);
  });

  it('reports a timeout when the service succeeds but the group never syncs', async () => {
    vi.useFakeTimers();
    const harness = groupingHarness(async () => undefined);
    const applied = harness.section.applyGrouping();
    await vi.advanceTimersByTimeAsync(5000);
    await vi.advanceTimersByTimeAsync(1000);
    await applied;
    expect(harness.notifications).toEqual(['Timed out waiting for the group to update']);
  });
});

describe('coordinator change and unjoin scenarios', () => {
  it('builds the join list from selected players when the coordinator changes', () => {
    const item = (id: string, isSelected: boolean) => ({ player: { id }, isSelected }) as unknown as GroupingItem;
    // A+C grouped, B listed before C; switching to B+C must join C to B even
    // though C belonged to the old group.
    const items = [item('media_player.a', false), item('media_player.b', true), item('media_player.c', true)];
    const result = getGroupingChanges(items, ['media_player.a', 'media_player.c'], 'media_player.a');
    expect(result).toEqual({ unJoin: ['media_player.a'], join: ['media_player.c'], newMainPlayer: 'media_player.b' });
  });

  it('runs unjoin after a failed join and finishes it on observed state while its call hangs', async () => {
    vi.useFakeTimers();
    const harness = groupingHarness(
      async () => {
        throw new Error('join timeout');
      },
      () => new Promise<void>(() => undefined),
      true,
    );
    const applied = harness.section.applyGrouping();
    // Join fails but the speakers are in; TV is then removed from the group.
    harness.setGroupMembers(['media_player.vardagsrum', 'media_player.kontor', 'media_player.kok']);
    await vi.advanceTimersByTimeAsync(500);
    await vi.advanceTimersByTimeAsync(1000);
    await applied;
    expect(harness.unJoin).toHaveBeenCalledWith(['media_player.tv']);
    expect(harness.activatePredefinedGroup).toHaveBeenCalled();
    expect(harness.notifications).toEqual([]);
  });

  it('reports a genuine unjoin timeout when TV stays in the group', async () => {
    vi.useFakeTimers();
    const harness = groupingHarness(
      async () => undefined,
      async () => {
        throw new Error('unjoin timeout');
      },
      true,
    );
    harness.setGroupMembers(['media_player.vardagsrum', 'media_player.kontor', 'media_player.kok', 'media_player.tv']);
    const applied = harness.section.applyGrouping();
    await vi.advanceTimersByTimeAsync(5000);
    await vi.advanceTimersByTimeAsync(1000);
    await applied;
    expect(harness.notifications).toEqual(['unjoin timeout']);
  });
});
