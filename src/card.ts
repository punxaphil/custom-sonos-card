import { HomeAssistant } from 'custom-card-helpers';
import { css, html, LitElement } from 'lit';
import { property, state } from 'lit/decorators.js';
import { choose } from 'lit/directives/choose.js';
import Store from './model/store';
import { CardConfig, Section } from './types';
import './components/footer';
import './editor/editor';
import './components/shuffle';
import './components/repeat';
import './components/source';
import { ACTIVE_PLAYER_EVENT, CALL_MEDIA_DONE, CALL_MEDIA_STARTED } from './constants';
import { when } from 'lit/directives/when.js';
import { styleMap } from 'lit-html/directives/style-map.js';
import { cardDoesNotContainAllSections, getHeight, getWidth, isQueueSupported, isSonosCard } from './utils/utils';
import { normalizePlayerConfig } from './utils/player-config';

const { GROUPING, GROUPS, MEDIA_BROWSER, PLAYER, VOLUMES, QUEUE, SEARCH } = Section;
const TITLE_HEIGHT = 2;
const FOOTER_HEIGHT = 5;

export class Card extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;
  @property({ attribute: false }) config!: CardConfig;
  @state() section!: Section;
  @state() store!: Store;
  @state() showLoader!: boolean;
  @state() loaderTimestamp!: number;
  @state() cancelLoader!: boolean;
  @state() activePlayerId?: string;
  @state() configError: string | null = null;
  @state() artworkBackgroundExtended = false;

  render() {
    this.createStore();
    let height = getHeight(this.config);
    const sections = this.config.sections;
    const showFooter = !sections || sections.length > 1;
    const footerHeight = this.config.footerHeight || FOOTER_HEIGHT;
    const contentHeight = showFooter ? height - footerHeight : height;
    const title = this.config.title;
    height = title ? height + TITLE_HEIGHT : height;
    const noPlayersText = isSonosCard(this.config)
      ? 'No supported players found'
      : "No players found. Make sure you have configured entities in the card's configuration, or configured `entityPlatform`.";
    return html`
      <ha-card style=${this.haCardStyle(height)}>
        <div class="loader" ?hidden=${!this.showLoader}>
          <ha-circular-progress indeterminate></ha-circular-progress></div
        >
        </div>
        ${title ? html`<div class="title">${title}</div>` : html``}
        ${this.configError ? html`<div class="no-players">${this.configError}</div>` : html``}
        <div class="content" style=${this.contentStyle(contentHeight, showFooter)}>
          ${
            this.activePlayerId
              ? choose(this.section, [
                  [PLAYER, () => html` <sonos-player .store=${this.store} @artwork-background-extended=${this.artworkExtendedListener}></sonos-player>`],
                  [GROUPS, () => html` <sonos-groups .store=${this.store} @active-player=${this.activePlayerListener}></sonos-groups>`],
                  [GROUPING, () => html`<sonos-grouping .store=${this.store} @active-player=${this.activePlayerListener}></sonos-grouping>`],
                  [VOLUMES, () => html` <sonos-volumes .store=${this.store}></sonos-volumes>`],
                  [MEDIA_BROWSER, () => html`<sonos-media-browser .store=${this.store} @item-selected=${this.onMediaItemSelected}></sonos-media-browser>`],
                  [QUEUE, () => html`<sonos-queue .store=${this.store} @item-selected=${this.onMediaItemSelected}></sonos-queue>`],
                  [SEARCH, () => html`<sonos-search .store=${this.store} @item-selected=${this.onMediaItemSelected}></sonos-search>`],
                ])
              : html`<div class="no-players">${noPlayersText}</div>`
          }
        </div>
        ${when(
          showFooter,
          () =>
            html`<sonos-footer
              style=${this.footerStyle(footerHeight)}
              .config=${this.config}
              .section=${this.section}
              @show-section=${this.showSectionListener}
            >
            </sonos-footer>`,
        )}
      </ha-card>
    `;
  }
  private createStore() {
    if (this.activePlayerId) {
      this.store = new Store(this.hass, this.config, this.section, this, this.activePlayerId);
    } else {
      this.store = new Store(this.hass, this.config, this.section, this);
      this.activePlayerId = this.store.activePlayer?.id;
    }
  }
  getCardSize() {
    return 3;
  }

  static getConfigElement() {
    return document.createElement('sonos-card-editor');
  }

  connectedCallback() {
    super.connectedCallback();
    if (cardDoesNotContainAllSections(this.config)) {
      window.addEventListener(ACTIVE_PLAYER_EVENT, this.activePlayerListener);
    }
    window.addEventListener(CALL_MEDIA_STARTED, this.callMediaStartedListener);
    window.addEventListener(CALL_MEDIA_DONE, this.callMediaDoneListener);
    if (!this.config.storePlayerInSessionStorage && !this.config.doNotRememberSelectedPlayer) {
      window.addEventListener('hashchange', this.hashChangeListener);
    }
  }

  disconnectedCallback() {
    window.removeEventListener(ACTIVE_PLAYER_EVENT, this.activePlayerListener);
    window.removeEventListener(CALL_MEDIA_STARTED, this.callMediaStartedListener);
    window.removeEventListener(CALL_MEDIA_DONE, this.callMediaDoneListener);
    window.removeEventListener('hashchange', this.hashChangeListener);
    super.disconnectedCallback();
  }

  private hashChangeListener = () => {
    this.activePlayerId = undefined;
    this.createStore();
  };

  private artworkExtendedListener = (event: Event) => {
    this.artworkBackgroundExtended = !!(event as CustomEvent).detail?.extended;
  };

  private showSectionListener = (event: Event) => {
    const section = (event as CustomEvent).detail;
    if (!this.config.sections || this.config.sections.indexOf(section) > -1) {
      this.section = section;
    }
  };

  private callMediaStartedListener = (event: Event) => {
    if (!this.showLoader && (!this.config.sections || (event as CustomEvent).detail.section === this.section)) {
      this.cancelLoader = false;
      setTimeout(() => {
        if (!this.cancelLoader) {
          this.showLoader = true;
          this.loaderTimestamp = Date.now();
        }
      }, 300);
    }
  };

  private callMediaDoneListener = () => {
    this.cancelLoader = true;
    const duration = Date.now() - this.loaderTimestamp;
    if (this.showLoader) {
      if (duration < 1000) {
        setTimeout(() => (this.showLoader = false), 1000 - duration);
      } else {
        this.showLoader = false;
      }
    }
  };

  activePlayerListener = (event: Event) => {
    const newEntityId = (event as CustomEvent).detail.entityId;
    if (newEntityId !== this.activePlayerId) {
      this.activePlayerId = newEntityId;
      if (this.config.sections?.includes(PLAYER)) {
        this.section = PLAYER;
      }
      this.requestUpdate();
    }
  };

  private onMediaItemSelected = () => {
    if (this.config.sections?.includes(PLAYER)) {
      setTimeout(() => (this.section = PLAYER), 1000);
    }
  };

  haCardStyle(height: number) {
    const width = getWidth(this.config);
    const minWidth = this.config.minWidth ?? 20;
    return styleMap({
      color: 'var(--secondary-text-color)',
      height: `${height}rem`,
      minWidth: `${minWidth}rem`,
      maxWidth: `${width}rem`,
      overflow: 'hidden',
      // only set borderRadius if this.config.style.borderRadius is set, otherwise the card looks weird with box-shadow
      ...(this.config.style?.borderRadius ? { borderRadius: this.config.style.borderRadius } : {}),
      ...(this.config.baseFontSize
        ? {
            fontSize: `${this.config.baseFontSize}rem`,
            '--sonos-font-size': `${this.config.baseFontSize}rem`,
            '--ha-font-size-s': '0.75em',
            '--ha-font-size-m': '0.875em',
            '--ha-font-size-l': '1em',
            '--ha-font-size-xl': '1.125em',
            '--ha-font-size-2xl': '1.25em',
            '--ha-font-size-4xl': '1.5em',
          }
        : {}),
      ...(this.config.fontFamily
        ? {
            fontFamily: this.config.fontFamily,
            '--mdc-typography-font-family': this.config.fontFamily,
            '--ha-font-family-body': this.config.fontFamily,
          }
        : {}),
    });
  }

  footerStyle(height: number) {
    const background = this.config.player?.artwork?.background;
    const coverCard = typeof background === 'object' && !!background.overlayCoverCard;
    const extendToFooter = this.section === PLAYER && this.artworkBackgroundExtended && !coverCard;
    const opacity = (typeof background === 'object' ? background.overlayOpacity : undefined) ?? 0.9;
    const overlayColor = typeof background === 'object' ? background.overlayColor : undefined;
    return styleMap({
      height: `${height}rem`,
      padding: '0 1rem',
      position: 'relative',
      // Section buttons get the same overlay background as header/controls
      // so they stay readable on top of the extended artwork background.
      ...(extendToFooter ? { backgroundColor: overlayColor ?? `rgba(var(--rgb-card-background-color), ${opacity})` } : {}),
    });
  }

  private contentStyle(height: number, showFooter: boolean) {
    const extendToFooter = showFooter && this.section === PLAYER && this.artworkBackgroundExtended;
    return styleMap({
      overflowY: extendToFooter ? 'visible' : 'auto',
      height: `${height}rem`,
    });
  }

  setConfig(config: CardConfig) {
    const newConfig = JSON.parse(JSON.stringify(config));
    newConfig.player = normalizePlayerConfig(newConfig.player);
    for (const [key, value] of Object.entries(newConfig)) {
      if (Array.isArray(value) && value.length === 0) {
        delete newConfig[key];
      }
    }
    const showQueue = isQueueSupported(newConfig);
    const sections = newConfig.sections || Object.values(Section).filter((section) => showQueue || section !== QUEUE);
    if (newConfig.startSection && sections.includes(newConfig.startSection)) {
      this.section = newConfig.startSection;
    } else if (sections) {
      this.section = sections.includes(PLAYER)
        ? PLAYER
        : sections.includes(MEDIA_BROWSER)
          ? MEDIA_BROWSER
          : sections.includes(GROUPS)
            ? GROUPS
            : sections.includes(GROUPING)
              ? GROUPING
              : sections.includes(SEARCH)
                ? SEARCH
                : sections.includes(QUEUE) && showQueue
                  ? QUEUE
                  : VOLUMES;
    } else {
      this.section = PLAYER;
    }

    newConfig.mediaBrowser = newConfig.mediaBrowser ?? {};
    newConfig.mediaBrowser.favorites = newConfig.mediaBrowser.favorites ?? {};
    newConfig.mediaBrowser.itemsPerRow = newConfig.mediaBrowser.itemsPerRow || 4;
    // support custom:auto-entities
    if (newConfig.entities?.length && newConfig.entities[0].entity) {
      newConfig.entities = newConfig.entities.map((entity: { entity: string }) => entity.entity);
    }
    if (isSonosCard(newConfig) && newConfig.entityPlatform === undefined) {
      newConfig.entityPlatform = 'sonos';
      if (newConfig.showNonSonosPlayers) {
        newConfig.entityPlatform = undefined;
      }
    }
    this.configError = this.getConfigError(newConfig);
    if (this.config && newConfig.entityId && newConfig.entityId !== this.config.entityId) {
      this.activePlayerId = newConfig.entityId;
    }
    this.config = newConfig;
  }

  private getConfigError(config: CardConfig): string | null {
    const isMusicAssistant = config.entityPlatform === 'music_assistant';
    const hasShowNonSonos = !!config.showNonSonosPlayers;
    const hasOtherPlatform = !!config.entityPlatform && config.entityPlatform !== 'music_assistant' && config.entityPlatform !== 'sonos';
    const activeCount = [isMusicAssistant, hasShowNonSonos, hasOtherPlatform].filter(Boolean).length;
    if (activeCount > 1) {
      return 'Conflicting configuration: only one of useMusicAssistant, showNonSonosPlayers, or entityPlatform can be set at a time. Please fix your configuration.';
    }
    return null;
  }

  static get styles() {
    return css`
      :host {
        --mdc-icon-button-size: 3rem;
        --mdc-icon-size: 2rem;
      }
      ha-circular-progress {
        --md-sys-color-primary: var(--primary-color);
      }
      .loader {
        position: absolute;
        z-index: 1000;
        top: 50%;
        left: 50%;
        transform: translate(-50%, -50%);
        --mdc-theme-primary: var(--primary-color);
      }
      .title {
        margin: 0.4rem 0;
        text-align: center;
        font-weight: bold;
        font-size: calc(var(--sonos-font-size, 1rem) * 1.2);
        color: var(--secondary-text-color);
      }
      .no-players {
        text-align: center;
        margin-top: 50%;
      }
    `;
  }
}
