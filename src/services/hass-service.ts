import { HomeAssistant } from 'custom-card-helpers';
import { GetQueueResponse, MediaPlayerItem, Section, TemplateResult } from '../types';
import { ServiceCallRequest } from 'custom-card-helpers/dist/types';
import { CALL_MEDIA_DONE, CALL_MEDIA_STARTED } from '../constants';
import { MediaPlayer } from '../model/media-player';
import { customEvent } from '../utils/utils';
import { MusicAssistantService } from './music-assistant-service';

export default class HassService {
  private readonly hass: HomeAssistant;
  private readonly currentSection: Section;
  private readonly card: Element;
  public readonly musicAssistantService: MusicAssistantService;

  constructor(hass: HomeAssistant, section: Section, card: Element, musicAssistantUsername?: string) {
    this.hass = hass;
    this.currentSection = section;
    this.card = card;
    this.musicAssistantService = new MusicAssistantService(hass, musicAssistantUsername);
  }

  async callWithLoader<T>(action: () => Promise<T>): Promise<T> {
    this.card.dispatchEvent(customEvent(CALL_MEDIA_STARTED, { section: this.currentSection }));
    try {
      return await action();
    } finally {
      this.card.dispatchEvent(customEvent(CALL_MEDIA_DONE));
    }
  }

  async callMediaService(service: string, inOptions: ServiceCallRequest['serviceData'], options?: { notifyOnError?: boolean; skipLoader?: boolean }) {
    const call = () => {
      if (options?.notifyOnError === undefined) {
        return this.hass.callService('media_player', service, inOptions);
      }
      // The frontend's callService takes target and notifyOnError after the
      // service data; custom-card-helpers' type only declares the first four
      // parameters. Callers that verify the result themselves (grouping)
      // suppress the frontend's error toast and surface real failures only.
      const callService = this.hass.callService as (
        domain: string,
        service: string,
        serviceData?: ServiceCallRequest['serviceData'],
        target?: ServiceCallRequest['target'],
        notifyOnError?: boolean,
      ) => Promise<void>;
      return callService('media_player', service, inOptions, undefined, options.notifyOnError);
    };
    if (options?.skipLoader) {
      // The grouping section has its own spinner tied to observed state;
      // the card-level loader would otherwise spin until HA's call settles.
      await call();
    } else {
      await this.callWithLoader(call);
    }
  }

  async callService(domain: string, service: string, serviceData?: Record<string, unknown>) {
    await this.hass.callService(domain, service, serviceData);
  }

  async renderTemplate<T>(template: string, defaultValue: T): Promise<T> {
    return new Promise<T>((resolve) => {
      const subscribeMessage = {
        type: 'render_template',
        template,
      };
      try {
        this.hass.connection
          .subscribeMessage<TemplateResult<T>>((response) => {
            try {
              resolve(response.result);
            } catch {
              resolve(defaultValue);
            }
          }, subscribeMessage)
          .then((unsub) => unsub());
      } catch {
        resolve(defaultValue);
      }
    });
  }

  /**
   * Subscribe to a template and get pushed results whenever the entities it
   * reads change. Returns an unsubscribe function.
   */
  subscribeTemplate<T>(template: string, onResult: (result: T) => void): Promise<() => void> {
    return this.hass.connection.subscribeMessage<TemplateResult<T>>((response) => onResult(response.result), { type: 'render_template', template });
  }

  async getRelatedEntities(player: MediaPlayer, ...entityTypes: string[]) {
    const template = `{{ device_entities(device_id('${player.id}')) }}`;
    const result = await this.renderTemplate<string[]>(template, []);
    return result.filter((item: string) => entityTypes.some((type) => item.includes(type))).map((item) => this.hass.states[item]);
  }

  private isMusicAssistant(mediaPlayer: MediaPlayer): boolean {
    return this.musicAssistantService.isMusicAssistantPlayer(mediaPlayer);
  }

  async getQueue(mediaPlayer: MediaPlayer): Promise<MediaPlayerItem[]> {
    if (this.isMusicAssistant(mediaPlayer)) {
      return await this.musicAssistantService.getQueue(mediaPlayer);
    }
    return await this.getSonosQueue(mediaPlayer);
  }

  private async getSonosQueue(mediaPlayer: MediaPlayer): Promise<MediaPlayerItem[]> {
    const ret = await this.hass.callWS<GetQueueResponse>({
      type: 'call_service',
      domain: 'sonos',
      service: 'get_queue',
      target: {
        entity_id: mediaPlayer.id,
      },
      return_response: true,
    });
    const queueItems = ret.response[mediaPlayer.id];
    return queueItems.map((item) => {
      return {
        title: `${item.media_artist} - ${item.media_title}`,
        media_content_id: item.media_content_id,
        media_content_type: item.media_content_type,
      };
    });
  }

  async removeFromQueue(mediaPlayer: MediaPlayer, queuePosition: number, queueItemId?: string) {
    if (this.isMusicAssistant(mediaPlayer) && queueItemId) {
      await this.musicAssistantService.removeQueueItem(mediaPlayer, queueItemId);
    } else {
      await this.hass.callService('sonos', 'remove_from_queue', {
        entity_id: mediaPlayer.id,
        queue_position: queuePosition,
      });
    }
  }

  async clearQueue(mediaPlayer: MediaPlayer) {
    await this.hass.callService('media_player', 'clear_playlist', { entity_id: mediaPlayer.id });
  }

  async setSleepTimer(mediaPlayer: MediaPlayer, sleepTimer: number) {
    await this.hass.callService('sonos', 'set_sleep_timer', {
      entity_id: mediaPlayer.id,
      sleep_time: sleepTimer,
    });
  }

  async cancelSleepTimer(player: MediaPlayer) {
    await this.hass.callService('sonos', 'clear_sleep_timer', {
      entity_id: player.id,
    });
  }

  async setSwitch(entityId: string, state: boolean) {
    await this.hass.callService('switch', state ? 'turn_on' : 'turn_off', {
      entity_id: entityId,
    });
  }

  async setNumber(entityId: string, value: number) {
    await this.hass.callService('number', 'set_value', {
      entity_id: entityId,
      value,
    });
  }

  async setRelatedEntityValue(player: MediaPlayer, name: string, value: number | boolean | undefined) {
    if (value === undefined) {
      return;
    }
    const type = typeof value === 'number' ? 'number' : 'switch';
    const entityId = await this.getRelatedEntityId(player, type, name);
    if (!entityId) {
      return;
    }
    if (typeof value === 'number') {
      await this.setNumber(entityId, value);
    } else {
      await this.setSwitch(entityId, value);
    }
  }

  async getRelatedEntityId(player: MediaPlayer, entityType: string, namePart: string) {
    const entities = await this.getRelatedEntities(player, entityType);
    return entities.find((e) => e?.entity_id?.toLowerCase().includes(namePart.toLowerCase()))?.entity_id;
  }
}
