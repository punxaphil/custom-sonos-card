import { HomeAssistant } from 'custom-card-helpers';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  dispatchActivePlayerId,
  entityMatchMxmp,
  entityMatchSonos,
  getGroupingChanges,
  getGroupPlayerIds,
  getHeight,
  getSpeakerList,
  getWidth,
} from '../../src/utils/utils';
import { HassEntity } from 'home-assistant-js-websocket';
import { CardConfig, PredefinedGroup, Section } from '../../src/types';
import { ACTIVE_PLAYER_EVENT, ACTIVE_PLAYER_EVENT_INTERNAL } from '../../src/constants';
import { GroupingItem } from '../../src/model/grouping-item';
import { MediaPlayer } from '../../src/model/media-player';

function entity(entityId: string, friendlyName: string) {
  return {
    entity_id: entityId,
    attributes: {
      friendly_name: friendlyName,
    },
  } as unknown as HassEntity;
}

const entityOne = entity('1', 'PlayerOne');
const entityTwo = entity('2', 'PlayerTwo');
const entityThree = entity('3', 'PlayerThree');
const entities = [entityOne, entityTwo, entityThree];
const groupMembers = [entityOne.entity_id, entityTwo.entity_id];
let config: CardConfig;
const elemDispatchEvent = vi.fn();
const element = {
  dispatchEvent: elemDispatchEvent,
} as unknown as Element;

export function newConfig(config: Partial<CardConfig>) {
  return { type: 'custom:sonos-card', sections: [], ...config };
}

function hassEntity(entity: string) {
  return {
    entity_id: entity,
    attributes: {},
    context: { id: '', user_id: null, parent_id: null },
    state: 'on',
    last_changed: '',
    last_updated: '',
  };
}

describe('Utils', () => {
  beforeEach(() => {
    entityOne.attributes.group_members = [];
    config = newConfig({ entities: ['entity1'] });
  });
  describe('getSpeakerList', () => {
    beforeEach(() => {
      entityOne.attributes.group_members = groupMembers;
    });
    it('group', () => {
      // Arrange
      const mainPlayer: MediaPlayer = new MediaPlayer(entityOne, config, entities);
      // Act
      const speakerList = getSpeakerList(mainPlayer);
      // Assert
      expect(speakerList).toBe(`${entityOne.attributes.friendly_name} + ${entityTwo.attributes.friendly_name}`);
    });
    it('single', () => {
      // Arrange
      entityOne.attributes.group_members = [entityOne.entity_id];
      const mainPlayer: MediaPlayer = new MediaPlayer(entityOne, config, [entityOne]);
      // Act
      const speakerList = getSpeakerList(mainPlayer);
      // Assert
      expect(speakerList).toBe(entityOne.attributes.friendly_name);
    });
    it('predefined group', () => {
      // Arrange
      const pg = {
        entities: groupMembers.map((i) => ({ player: { id: i } })),
        name: 'Group 1',
      } as unknown as PredefinedGroup;
      const mainPlayer: MediaPlayer = new MediaPlayer(entityOne, config, entities);
      // Act
      const speakerList = getSpeakerList(mainPlayer, [pg]);
      // Assert
      expect(speakerList).toBe(pg.name);
    });
    it('predefined groups with the same speakers pick the one whose volumes match', () => {
      // Arrange
      entityOne.attributes.volume_level = 0.1;
      entityTwo.attributes.volume_level = 0.22;
      const group = (name: string, volume: number, overrides: Record<string, number> = {}) =>
        ({
          name,
          volume,
          entities: groupMembers.map((i) => ({ player: { id: i }, volume: overrides[i] })),
        }) as unknown as PredefinedGroup;
      const loud = group('Loud', 40);
      const quiet = group('Quiet', 10, { [entityTwo.entity_id]: 22 });
      const mainPlayer: MediaPlayer = new MediaPlayer(entityOne, config, entities);
      // Act
      const speakerList = getSpeakerList(mainPlayer, [loud, quiet]);
      // Assert
      expect(speakerList).toBe('Quiet');
    });
    it('predefined groups with the same speakers fall back to the first when no volumes match', () => {
      // Arrange
      entityOne.attributes.volume_level = 0.33;
      entityTwo.attributes.volume_level = 0.33;
      const group = (name: string, volume: number) =>
        ({ name, volume, entities: groupMembers.map((i) => ({ player: { id: i } })) }) as unknown as PredefinedGroup;
      const mainPlayer: MediaPlayer = new MediaPlayer(entityOne, config, entities);
      // Act
      const speakerList = getSpeakerList(mainPlayer, [group('Loud', 40), group('Quiet', 10)]);
      // Assert
      expect(speakerList).toBe('Loud');
    });
  });

  describe('dispatchActivePlayerId', () => {
    it('not all sections', () => {
      // Arrange
      const spy = vi.spyOn(window, 'dispatchEvent');

      // Act
      dispatchActivePlayerId(entityOne.entity_id, config, element);

      // Assert
      const customEvent = spy.mock.calls[0][0] as CustomEvent;
      expect(customEvent.type).toBe(ACTIVE_PLAYER_EVENT);
      expect(customEvent.detail.entityId).toBe(entityOne.entity_id);
    });
    it('all sections', () => {
      // Arrange
      config.sections = Object.values(Section);

      // Act
      dispatchActivePlayerId(entityOne.entity_id, config, element);

      // Assert
      const customEvent = elemDispatchEvent.mock.calls[0][0] as CustomEvent;
      expect(customEvent.type).toBe(ACTIVE_PLAYER_EVENT_INTERNAL);
      expect(customEvent.detail.entityId).toBe(entityOne.entity_id);
    });
  });
  describe('getHeight', () => {
    it('%', () => {
      // Arrange
      config.heightPercentage = 50;
      config.widthPercentage = 25;
      // Act
      const height = getHeight(config);
      const width = getWidth(config);
      // Assert
      expect(height).toBe(20);
      expect(width).toBe(10);
    });
    it('default', () => {
      // Arrange
      // Act
      const height = getHeight(config);
      const width = getWidth(config);
      // Assert
      expect(height).toBe(40);
      expect(width).toBe(40);
    });
  });

  describe('getGroupingChanges', () => {
    it.each([
      [[false, true, true], [entityOne, entityTwo], '1', ['2'], ['3'], '1'],
      [[false, false, true], [entityOne, entityTwo], '1', [], ['3'], '1'],
      [[true, false, false], [entityOne, entityTwo], '1', ['1'], [], '2'],
      [[true, false, false], [entityOne, entityTwo], '3', ['1'], [], '3'],
      [[false, true, true], [entityOne], '1', [], ['2', '3'], '1'],
      [[false, true, true], [entityOne], '1', [], ['2', '3'], '1'],
    ])('modified %j, joined %j, active %i -> unJoin %j, join %j, newMain %i', (modified, joined, active, unJoin, join, newMain) => {
      // Arrange
      joined.forEach((j) => (j.attributes.group_members = joined.map((m) => m.entity_id)));
      const mainPlayer: MediaPlayer = new MediaPlayer(entityOne, config, entities);
      const secondPlayer: MediaPlayer = new MediaPlayer(entityTwo, config, entities);
      const thirdPlayer: MediaPlayer = new MediaPlayer(entityThree, config, entities);
      const groupingItems = [
        new GroupingItem(mainPlayer, mainPlayer, modified[0]),
        new GroupingItem(secondPlayer, mainPlayer, modified[1]),
        new GroupingItem(thirdPlayer, mainPlayer, modified[2]),
      ];

      // Act
      const joinedIds = joined.map((j) => j.entity_id);
      const result = getGroupingChanges(groupingItems, joinedIds, active);

      // Assert
      expect(result).toEqual({
        unJoin: unJoin,
        join: join,
        newMainPlayer: newMain,
      });
    });
  });

  describe('getGroupPlayerIds', () => {
    it('should return group members if they exist', () => {
      const entity = {
        entity_id: 'entity1',
        attributes: {
          group_members: ['entity2', 'entity3'],
        },
      } as unknown as HassEntity;

      const result = getGroupPlayerIds(entity);
      expect(result).toEqual(['entity2', 'entity3']);
    });

    it('should filter out null and undefined group members', () => {
      const entity = {
        entity_id: 'entity1',
        attributes: {
          group_members: ['entity2', null, 'entity3', undefined],
        },
      } as unknown as HassEntity;

      const result = getGroupPlayerIds(entity);
      expect(result).toEqual(['entity2', 'entity3']);
    });

    it('should return entity_id if group members are empty', () => {
      const entity = {
        entity_id: 'entity1',
        attributes: {
          group_members: [],
        },
      } as unknown as HassEntity;

      const result = getGroupPlayerIds(entity);
      expect(result).toEqual(['entity1']);
    });

    it('should return entity_id if group members is a list of null', () => {
      const entity = {
        entity_id: 'entity1',
        attributes: {
          group_members: [null],
        },
      } as unknown as HassEntity;

      const result = getGroupPlayerIds(entity);
      expect(result).toEqual(['entity1']);
    });

    it('should return entity_id if group members are not defined', () => {
      const entity = {
        entity_id: 'entity1',
        attributes: {},
      } as unknown as HassEntity;

      const result = getGroupPlayerIds(entity);
      expect(result).toEqual(['entity1']);
    });
  });

  describe('entityMatch', () => {
    function createEntities() {
      return {
        entities: {
          entity1: { platform: 'sonos' },
          entity2: { platform: 'chromecast' },
          entity3: { platform: 'sonos' },
          entity4: {},
          entity5: { platform: 'bose' },
        },
      } as unknown as HomeAssistant;
    }
    let hassWithEntities = createEntities();

    beforeEach(() => {
      hassWithEntities = createEntities();
    });
    describe('entityMatchSonos', () => {
      it.each([
        ['entity1', { entities: ['entity1'] }, true],
        ['entity1', { entities: ['entity2'] }, false],
        ['entity1', { entities: ['entity1'], excludeItemsInEntitiesList: true }, false],
        ['entity1', { entities: ['entity2'], excludeItemsInEntitiesList: true }, true],
        ['entity1', { entityPlatform: 'sonos' }, true],
        ['entity1', { entityPlatform: 'sonos', entities: ['entity1'] }, true],
        ['entity1', { entityPlatform: 'sonos', entities: ['entity2'] }, false],
        ['entity1', { entityPlatform: 'bose' }, false],
        ['entity5', { entityPlatform: 'bose' }, true],
        ['entity1', {}, true],
        ['entity4', {}, true],
        ['entity4', { entityPlatform: 'sonos' }, false],
      ])('when entity is %j, config is %j: should return %j', (entity_id, config, expected) => {
        // Act

        const result = entityMatchSonos(newConfig(config), hassEntity(entity_id), hassWithEntities);

        // Assert
        expect(result).toBe(expected);
      });
    });

    describe('entityMatchMxmp', () => {
      it.each([
        ['entity1', { entities: ['entity1'] }, true],
        ['entity1', { entities: ['entity2'] }, false],
        ['entity1', { entities: ['entity1'], excludeItemsInEntitiesList: true }, false],
        ['entity1', { entities: ['entity2'], excludeItemsInEntitiesList: true }, true],
        ['entity1', { entityPlatform: 'sonos' }, true],
        ['entity1', { entityPlatform: 'sonos', entities: ['entity1'] }, true],
        ['entity1', { entityPlatform: 'sonos', entities: ['entity2'] }, false],
        ['entity1', { entityPlatform: 'bose' }, false],
        ['entity5', { entityPlatform: 'bose' }, true],
        ['entity1', {}, false],
        ['entity4', {}, false],
        ['entity4', { entityPlatform: 'sonos' }, false],
      ])('when entity is %j, config is %j: should return %j', (entity_id, config, expected) => {
        // Act
        const result = entityMatchMxmp(newConfig({ ...config, type: 'custom:maxi-media-player' }), hassEntity(entity_id), hassWithEntities);

        // Assert
        expect(result).toBe(expected);
      });
    });
  });
});
