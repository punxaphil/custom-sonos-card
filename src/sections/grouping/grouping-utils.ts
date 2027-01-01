import Store from '../../model/store';
import { getGroupPlayerIds } from '../../utils/utils';
import { GroupingItem } from '../../model/grouping-item';

const SYNC_POLL_INTERVAL = 500;
const SYNC_TIMEOUT = 30_000;

export function buildGroupingItems(store: Store, modifiedItems: string[]): GroupingItem[] {
  const items = store.allMediaPlayers.map((player) => new GroupingItem(player, store.activePlayer, modifiedItems.includes(player.id)));
  const selected = items.filter((item) => item.isSelected);
  if (selected.length === 1) {
    selected[0].isDisabled = true;
  }
  if (store.config.grouping?.disableMainSpeakers) {
    const mainIds = store.allGroups.filter((p) => p.members.length > 1).map((p) => p.id);
    items.forEach((item) => {
      if (mainIds.includes(item.player.id)) {
        item.isDisabled = true;
      }
    });
  }
  if (!store.config.grouping?.dontSortMembersOnTop) {
    items.sort((a, b) => {
      if (a.isMain) {
        return -1;
      }
      if (b.isMain) {
        return 1;
      }
      if (a.currentlyJoined !== b.currentlyJoined) {
        return a.currentlyJoined ? -1 : 1;
      }
      return 0;
    });
  }
  return items;
}

export interface GroupSyncOptions {
  absentIds?: string[];
  timeout?: number;
  pollInterval?: number;
}

/**
 * Whether the main player's group already reflects the wanted change: every
 * expected player is a member and no removed player still is. Extra members
 * the card does not know about (excluded entities, other clients grouping in
 * parallel) must not block this — Home Assistant's own join wait requires an
 * exact member set and regularly times out even though the join succeeded,
 * so the card verifies against the observed state instead.
 */
export function isGroupSynced(store: Store, mainPlayerId: string, expectedIds: string[], absentIds: string[] = []): boolean {
  const mainEntity = store.hass.states[mainPlayerId];
  if (!mainEntity) {
    return false;
  }
  // The coordinator belongs to its own group even on platforms whose
  // group_members list omits it.
  const actualIds = new Set([mainPlayerId, ...getGroupPlayerIds(mainEntity)]);
  return expectedIds.every((id) => actualIds.has(id)) && absentIds.every((id) => !actualIds.has(id));
}

/**
 * Whether every removed player is standalone in its own observed group.
 * Checking only their absence from the destination group is not enough: when
 * switching from an existing A+B group to standalone C, A and B are already
 * absent from C even if the unjoin never happened.
 */
export function isUnjoined(store: Store, playerIds: string[], originalMainId?: string): boolean {
  const originalGroup = originalMainId ? store.hass.states[originalMainId] : undefined;
  const originalMembers = originalGroup ? getGroupPlayerIds(originalGroup) : [];
  return playerIds.every((id) => {
    // Still listed by the original group means not removed yet — this also
    // covers group-player members whose own state has no group_members and
    // unavailable speakers the coordinator still lists. A departing
    // coordinator is verified by its own standalone group below instead.
    if (id !== originalMainId && originalMembers.includes(id)) {
      return false;
    }
    const entity = store.hass.states[id];
    if (!entity) {
      // Unknown entity not listed by the original group: nothing to wait for.
      return true;
    }
    if (entity.state === 'unavailable') {
      return !originalMembers.includes(id);
    }
    return getGroupPlayerIds(entity).every((memberId) => memberId === id);
  });
}

export function waitForCondition(
  getStore: () => Store,
  condition: (store: Store) => boolean,
  { timeout = SYNC_TIMEOUT, pollInterval = SYNC_POLL_INTERVAL }: Omit<GroupSyncOptions, 'absentIds'> = {},
): Promise<boolean> {
  return new Promise((resolve) => {
    if (condition(getStore())) {
      resolve(true);
      return;
    }
    const timeoutTimer = setTimeout(() => {
      clearInterval(poll);
      resolve(condition(getStore()));
    }, timeout);
    const poll = setInterval(() => {
      if (condition(getStore())) {
        clearInterval(poll);
        clearTimeout(timeoutTimer);
        resolve(true);
      }
    }, pollInterval);
  });
}

export function waitForGroupSync(
  getStore: () => Store,
  mainPlayerId: string,
  expectedIds: string[],
  { absentIds = [], timeout = SYNC_TIMEOUT, pollInterval = SYNC_POLL_INTERVAL }: GroupSyncOptions = {},
): Promise<boolean> {
  return waitForCondition(getStore, (store) => isGroupSynced(store, mainPlayerId, expectedIds, absentIds), { timeout, pollInterval });
}
