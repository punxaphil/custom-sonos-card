import { html, LitElement } from 'lit';
import { property, state } from 'lit/decorators.js';
import Store from '../../model/store';
import { customEvent, dispatchActivePlayerId, getGroupingChanges } from '../../utils/utils';
import { HASS_ACTION } from '../../constants';
import { MediaPlayer } from '../../model/media-player';
import { PredefinedGroup } from '../../types';
import { GroupingItem } from '../../model/grouping-item';
import { groupingSectionStyles } from './grouping-section.styles';
import { buildGroupingItems, isGroupSynced, isUnjoined, waitForCondition } from './grouping-utils';
import './grouping-actions';
import './grouping-item-row';

const POST_SYNC_DELAY = 1000;
// After a join/unjoin service call settles, give the observed group state a
// short grace period to catch up before treating an error as real.
const SYNC_GRACE_TIMEOUT = 5000;

function errorMessage(error: unknown): string {
  // HA WebSocket failures can be plain { code, message } objects.
  return error instanceof Error ? error.message : String((error as { message?: unknown })?.message ?? error);
}

export class Grouping extends LitElement {
  @property({ attribute: false }) store!: Store;
  @state() modifiedItems: string[] = [];
  @state() selectedPredefinedGroup?: PredefinedGroup;
  @state() private applying = false;
  private groupingItems!: GroupingItem[];
  private frozenGroupingItems?: GroupingItem[];

  render() {
    if (!this.applying) {
      this.refreshFromStore();
    }
    const items = this.frozenGroupingItems ?? this.groupingItems;
    const { applying, selectedPredefinedGroup, modifiedItems, store } = this;
    const hasChanges = modifiedItems.length > 0 || !!selectedPredefinedGroup;
    const hideButtons = applying || !hasChanges || !!store.config.grouping?.skipApplyButton;
    return html`
      <div class="wrapper">
        <sonos-grouping-actions
          .store=${store}
          .selectedPredefinedGroup=${selectedPredefinedGroup}
          @grouping-action=${this.handleGroupingAction}
        ></sonos-grouping-actions>
        <div class="list">
          ${items.map(
            (item) => html`
              <sonos-grouping-item-row .store=${store} .item=${item} .applying=${applying} @toggle-item=${this.handleToggleItem}></sonos-grouping-item-row>
            `,
          )}
        </div>
        <div class="applying" ?hidden=${!applying}><ha-spinner></ha-spinner></div>
        <ha-control-button-group class="buttons" ?hidden=${hideButtons}>
          <ha-control-button class="apply" @click=${this.applyGrouping}> ${store.hass.localize('ui.common.apply') || 'Apply'} </ha-control-button>
          <ha-control-button @click=${this.cancelGrouping}> ${store.hass.localize('ui.common.cancel') || 'Cancel'} </ha-control-button>
        </ha-control-button-group>
      </div>
    `;
  }

  static get styles() {
    return groupingSectionStyles;
  }

  private handleGroupingAction(e: CustomEvent) {
    const { type, predefinedGroup } = e.detail;
    if (type === 'select-all') {
      this.selectAll();
    } else if (type === 'deselect-all') {
      this.deSelectAll();
    } else if (type === 'select-predefined-group') {
      this.selectPredefinedGroup(predefinedGroup);
    }
  }

  private handleToggleItem(e: CustomEvent) {
    this.toggleItem(e.detail);
  }

  private toggleItem(item: GroupingItem) {
    if (item.isDisabled || this.applying) {
      return;
    }
    this.toggleModifiedItem(item);
  }

  private toggleModifiedItem(item: GroupingItem) {
    this.modifiedItems = this.modifiedItems.includes(item.player.id)
      ? this.modifiedItems.filter((id) => id !== item.player.id)
      : [...this.modifiedItems, item.player.id];
    this.selectedPredefinedGroup = undefined;
  }

  async applyGrouping() {
    if (this.applying) {
      return;
    }
    const activePlayer = this.store.activePlayer;
    const joinedPlayers = this.store.getJoinedPlayerIds();
    const { unJoin, join, newMainPlayer } = getGroupingChanges(this.groupingItems, joinedPlayers, activePlayer.id);
    const selectedPG = this.selectedPredefinedGroup;
    const expectedIds = this.groupingItems
      .filter((i) => i.isSelected)
      .map((i) => i.player.id)
      .sort();
    this.frozenGroupingItems = this.groupingItems.map((item) =>
      Object.assign(new GroupingItem(item.player, activePlayer, item.isModified), {
        isSelected: item.isSelected,
      }),
    );
    this.applying = true;
    this.modifiedItems = [];
    this.selectedPredefinedGroup = undefined;
    try {
      const groupingError = await this.executeChanges(join, unJoin, newMainPlayer, expectedIds, activePlayer.id);
      if (groupingError) {
        // Before switching sections/players, which can detach this element;
        // with service-call toasts suppressed this is the only error surface.
        this.dispatchEvent(customEvent('hass-notification', { message: groupingError }));
      }
      this.switchActivePlayerIfNeeded(activePlayer, newMainPlayer, unJoin);
      if (selectedPG) {
        await this.store.mediaControlService.activatePredefinedGroup(selectedPG);
      }
      await new Promise((resolve) => setTimeout(resolve, POST_SYNC_DELAY));
    } finally {
      this.applying = false;
      this.frozenGroupingItems = undefined;
    }
  }

  private refreshFromStore() {
    this.groupingItems = buildGroupingItems(this.store, this.modifiedItems);
    const hasChanges = this.modifiedItems.length > 0 || !!this.selectedPredefinedGroup;
    if (this.store.config.grouping?.skipApplyButton && hasChanges) {
      this.applyGrouping();
    }
  }

  /**
   * Runs the join and unjoin calls, verifying each against the observed group
   * state instead of trusting the service call. Home Assistant's Sonos join
   * wait requires an exact member set and regularly times out — spinner
   * spinning, then an error toast — even though every speaker joined; the
   * call also used to abort the remaining changes (unjoin, predefined group
   * volumes) when it threw. Here a phase is done as soon as the state shows
   * it, errors only surface when the state never reaches the goal, and one
   * phase failing never skips the other.
   */
  private async executeChanges(
    join: string[],
    unJoin: string[],
    mainPlayer: string,
    expectedIds: string[],
    originalMainId: string,
  ): Promise<string | undefined> {
    let error: string | undefined;
    if (join.length) {
      error = await this.runGroupingCall(this.store.mediaControlService.join(mainPlayer, join), (store) => isGroupSynced(store, mainPlayer, expectedIds));
    }
    if (unJoin.length) {
      error = (await this.runGroupingCall(this.store.mediaControlService.unJoin(unJoin), (store) => isUnjoined(store, unJoin, originalMainId))) ?? error;
    }
    return error;
  }

  private async runGroupingCall(call: Promise<void>, isSynced: (store: Store) => boolean): Promise<string | undefined> {
    let callError: unknown;
    const settled = call.then(
      () => 'settled' as const,
      (e: unknown) => {
        callError = e;
        return 'settled' as const;
      },
    );
    const synced = waitForCondition(() => this.store, isSynced).then((ok) => (ok ? ('synced' as const) : ('sync-timeout' as const)));
    const first = await Promise.race([synced, settled]);
    if (first === 'synced') {
      // The group already shows the wanted state; the service call may still
      // be sitting in Home Assistant's own wait and eventually time out.
      // Its error is already captured above, so nothing surfaces.
      return undefined;
    }
    if (first === 'settled') {
      if (await waitForCondition(() => this.store, isSynced, { timeout: SYNC_GRACE_TIMEOUT })) {
        return undefined;
      }
      return callError ? errorMessage(callError) : 'Timed out waiting for the group to update';
    }
    // State never synced within the sync timeout while the call is still
    // pending: stop blocking the UI on it and report the failure. The call's
    // eventual error stays captured and unshown.
    return callError ? errorMessage(callError) : 'Timed out waiting for the group to update';
  }

  private switchActivePlayerIfNeeded(activePlayer: MediaPlayer, newMainPlayer: string, unJoin: string[]) {
    if (newMainPlayer !== activePlayer.id && !this.store.config.grouping?.dontSwitchPlayer) {
      dispatchActivePlayerId(newMainPlayer, this.store.config, this);
    }
    if (this.store.config.entityId && unJoin.includes(this.store.config.entityId) && this.store.config.grouping?.dontSwitchPlayer) {
      dispatchActivePlayerId(this.store.config.entityId, this.store.config, this);
    }
  }

  private cancelGrouping() {
    if (this.applying) {
      return;
    }
    this.modifiedItems = [];
    this.selectedPredefinedGroup = undefined;
  }

  private async selectPredefinedGroup(pg: PredefinedGroup) {
    if (pg.tapAction) {
      this.dispatchEvent(customEvent(HASS_ACTION, { config: { tap_action: pg.tapAction }, action: 'tap' }));
      return;
    }
    let hasChanges = false;
    for (const item of this.groupingItems) {
      const shouldBeSelected = pg.entities.some((e) => e.player.id === item.player.id);
      if (shouldBeSelected !== item.isSelected) {
        this.toggleModifiedItem(item);
        hasChanges = true;
      }
    }
    this.selectedPredefinedGroup = pg;
    if (!hasChanges && this.store.config.grouping?.skipApplyButton) {
      await this.store.mediaControlService.activatePredefinedGroup(pg);
      this.selectedPredefinedGroup = undefined;
    }
  }

  private selectAll() {
    this.groupingItems.filter((item) => !item.isSelected).forEach((item) => this.toggleItem(item));
  }

  private deSelectAll() {
    this.groupingItems.filter((item) => (!item.isMain && item.isSelected) || (item.isMain && !item.isSelected)).forEach((item) => this.toggleItem(item));
  }
}
