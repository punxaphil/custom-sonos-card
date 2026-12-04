import { css, html, LitElement } from 'lit';
import { property } from 'lit/decorators.js';
import { styleMap } from 'lit-html/directives/style-map.js';
import Store from '../../model/store';
import { dispatchActivePlayerId, getSpeakerList } from '../../utils/utils';
import { SESSION_STORAGE_PLAYER_ID } from '../../constants';
import { MediaPlayer } from '../../model/media-player';
import '../../components/playing-bars';
import './group-icons';

class Group extends LitElement {
  @property({ attribute: false }) store!: Store;
  @property({ attribute: false }) player!: MediaPlayer;
  @property({ type: Boolean }) selected = false;

  dispatchEntityIdEvent = () => {
    if (this.selected) {
      dispatchActivePlayerId(this.player.id, this.store.config, this);
    }
  };

  render() {
    const { hideCurrentTrack, itemMargin, backgroundColor, selectedBackgroundColor, speakersFontSize, titleFontSize, compact } = this.store.config.groups ?? {};
    const groupBackground = (this.selected && typeof selectedBackgroundColor === 'string' && selectedBackgroundColor.trim()) || backgroundColor;
    const currentTrack = hideCurrentTrack ? '' : this.player.getCurrentTrack();
    const speakerList = getSpeakerList(this.player, this.store.predefinedGroups);
    const icons = this.player.members.map((member) => member.attributes.icon).filter((icon) => icon);
    const buttonStyle = styleMap({
      ...(itemMargin ? { margin: itemMargin } : {}),
      ...(groupBackground ? { background: groupBackground } : {}),
    });
    const speakersStyle = styleMap(speakersFontSize ? { fontSize: `${speakersFontSize}rem` } : {});
    const titleStyle = styleMap(titleFontSize ? { fontSize: `${titleFontSize}rem` } : {});
    const isPlaying = this.player.isPlaying();
    const classes = compact ? 'compact' : '';
    return html`
      <ha-list-item-button class=${classes} aria-current=${this.selected} @click=${this.handleGroupClicked} style=${buttonStyle}>
        <sonos-group-icons slot="start" .icons=${icons}></sonos-group-icons>
        <span slot="headline" class="speakers" style=${speakersStyle}>${speakerList}</span>
        <span slot="supporting-text" class="song-title" style=${titleStyle} ?hidden=${!currentTrack}>${currentTrack}</span>
        <sonos-playing-bars slot="end" .show=${isPlaying} ?hidden=${!isPlaying}></sonos-playing-bars>
      </ha-list-item-button>
    `;
  }

  connectedCallback() {
    super.connectedCallback();
    this.dispatchEntityIdEvent();
  }

  private handleGroupClicked() {
    if (!this.selected) {
      this.selected = true;
      if (!this.store.config.doNotRememberSelectedPlayer) {
        if (this.store.config.storePlayerInSessionStorage) {
          window.sessionStorage.setItem(SESSION_STORAGE_PLAYER_ID, this.player.id);
        } else {
          const newUrl = window.location.href.replace(/#.*/g, '');
          window.location.replace(`${newUrl}#${this.player.id}`);
        }
      }
      this.dispatchEntityIdEvent();
    }
  }

  static get styles() {
    return css`
      :host {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
      }

      ha-list-item-button {
        --group-color: var(--primary-color);
        --ha-row-item-padding-inline: 0 16px;
        --ha-row-item-padding-block: 1em;
        --ha-row-item-gap: 0;
        --ha-list-item-focus-radius: 1rem;
        margin: 0.5rem 1rem;
        border-radius: 1rem;
        font: inherit;
        text-align: start;
        color: var(--secondary-text-color);
        background: var(--secondary-background-color);
        background: color-mix(in srgb, var(--group-color) 12%, var(--secondary-background-color));
      }

      [aria-current='true'] {
        --group-color: var(--accent-color);
      }

      .compact {
        --ha-row-item-padding-block: 0.1em;
        margin: 0.15rem 0.3rem;
      }

      .speakers {
        color: var(--secondary-text-color);
        white-space: initial;
        font-size: calc(var(--sonos-font-size, 1rem) * 1.1);
        font-weight: bold;
      }

      .song-title {
        color: var(--secondary-text-color);
        font-size: calc(var(--sonos-font-size, 1rem) * 0.9);
      }

      sonos-playing-bars {
        margin-left: 0.5rem;
      }

      [hidden] {
        display: none;
      }
    `;
  }
}

customElements.define('sonos-group', Group);
