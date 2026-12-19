import { css, html, LitElement, nothing } from 'lit';
import { property, state } from 'lit/decorators.js';
import MediaControlService from '../services/media-control-service';
import Store from '../model/store';
import { CardConfig, PlayerConfig } from '../types';
import { mdiPower, mdiVolumeHigh, mdiVolumeMinus, mdiVolumeMute, mdiVolumePlus } from '@mdi/js';
import { MediaPlayer } from '../model/media-player';
import { iconButtonStyle } from '../utils/utils';
import './icon-button';

class Volume extends LitElement {
  @property({ attribute: false }) store!: Store;
  private config!: CardConfig;
  private playerConfig!: PlayerConfig;
  private mediaControlService!: MediaControlService;
  @property({ attribute: false }) player!: MediaPlayer;
  @property({ type: Boolean }) updateMembers = true;
  @property() volumeClicked?: () => void;
  @property() slim: boolean = false;
  @property() isPlayer: boolean = false;
  @property() showUpDownButtons: boolean = false;
  @property() name?: string;
  @state() private sliderMoving: boolean = false;
  @state() private startVolumeSliderMoving: number = 0;
  private togglePower = async () => await this.mediaControlService.togglePower(this.player);

  render() {
    this.config = this.store.config;
    this.playerConfig = this.config.player ?? {};
    this.mediaControlService = this.store.mediaControlService;

    const volume = this.player.getVolume();
    const dynamicThreshold = Math.max(0, Math.min(this.config.dynamicVolumeSliderThreshold ?? 20, 100));
    const max = this.getMax(dynamicThreshold);
    const overThreshold = this.config.dynamicVolumeSlider && volume >= dynamicThreshold;

    const isMuted = this.updateMembers ? this.player.isGroupMuted() : this.player.isMemberMuted();
    const muteIcon = isMuted ? mdiVolumeMute : mdiVolumeHigh;
    const disabled = this.player.ignoreVolume;

    const globalSliderHeight = this.config.volumeSliderHeight;
    const sliderHeight = this.isPlayer ? (this.playerConfig.volumeSliderHeight ?? globalSliderHeight) : globalSliderHeight;
    const muteButtonSize = this.isPlayer ? this.playerConfig.volumeMuteButtonSize : undefined;
    const iconButtonSize = muteButtonSize ?? sliderHeight;
    const buttonStyle = iconButtonStyle(sliderHeight, iconButtonSize);
    const sliderStyle = sliderHeight ? `--control-slider-thickness: ${sliderHeight}rem;` : '';
    return html`
      <div class="volume" slim=${this.slim || nothing}>
        ${this.showUpDownButtons ? this.stepButton('down', buttonStyle) : nothing}
        <sonos-icon-button
          .disabled=${disabled}
          @click=${this.mute}
          .path=${muteIcon}
          hide=${(this.isPlayer && this.playerConfig.hideVolumeMuteButton) || nothing}
          style=${buttonStyle}
        >
        </sonos-icon-button>
        <div class="volume-slider">
          <ha-control-slider
            .value=${volume}
            max=${max}
            @value-changed=${this.volumeChanged}
            @slider-moved=${this.sliderMoved}
            .disabled=${disabled}
            class=${overThreshold ? 'over-threshold' : ''}
            style=${sliderStyle}
          ></ha-control-slider>
          <div class="volume-level" hide=${(this.isPlayer && this.playerConfig.hideVolumePercentage) || nothing}>
            <div style="flex: ${volume}">${volume > 0 ? '0%' : ''}</div>
            <div class="percentage">${volume}%</div>
            <div style="flex: ${max - volume};text-align: right">${volume < max ? `${max}%` : ''}</div>
          </div>
        </div>
        <div class="percentage-slim" hide=${this.slim && nothing}>${volume}%</div>
        ${this.showUpDownButtons ? this.stepButton('up', buttonStyle) : nothing}
        <sonos-icon-button hide=${this.store.hidePower()} @click=${this.togglePower} .path=${mdiPower} style=${buttonStyle}></sonos-icon-button>
      </div>
    `;
  }

  private stepButton(direction: 'down' | 'up', style: string) {
    const name = this.name ?? this.player.name;
    return html`<sonos-icon-button
      class="volume-step-button"
      .disabled=${this.player.ignoreVolume}
      @click=${direction === 'down' ? this.volumeDown : this.volumeUp}
      .path=${direction === 'down' ? mdiVolumeMinus : mdiVolumePlus}
      style=${style}
      title=${`${direction === 'down' ? 'Decrease' : 'Increase'} volume for ${name}`}
    ></sonos-icon-button>`;
  }

  private volumeDown = async () => await this.mediaControlService.volumeDown(this.player, this.updateMembers);
  private volumeUp = async () => await this.mediaControlService.volumeUp(this.player, this.updateMembers);

  private getMax(dynamicThreshold: number) {
    const volume = this.sliderMoving ? this.startVolumeSliderMoving : this.player.getVolume();
    const dynamicMax = Math.max(0, Math.min(this.config.dynamicVolumeSliderMax ?? 30, 100));
    return volume < dynamicThreshold && this.config.dynamicVolumeSlider ? dynamicMax : 100;
  }

  private async sliderMoved(e: Event) {
    if (this.config.changeVolumeOnSlide) {
      console.log('slider moved', this.config.changeVolumeOnSlide);
      if (!this.sliderMoving) {
        this.startVolumeSliderMoving = this.player.getVolume();
      }
      this.sliderMoving = true;
      return await this.setVolume(e);
    }
  }

  private async volumeChanged(e: Event) {
    this.sliderMoving = false;
    return await this.setVolume(e);
  }

  private async setVolume(e: Event) {
    const newVolume = numberFromEvent(e);
    return await this.mediaControlService.volumeSet(this.player, newVolume, this.updateMembers);
  }

  private async mute() {
    return await this.mediaControlService.toggleMute(this.player, this.updateMembers);
  }

  static get styles() {
    return css`
      ha-control-slider {
        --control-slider-color: var(--sonos-volume-slider-color, var(--primary-color));
      }

      ha-control-slider.over-threshold {
        --control-slider-color: var(--error-color);
      }

      ha-control-slider[disabled] {
        --control-slider-color: var(--disabled-text-color);
      }

      *[slim] * {
        --icon-button-size: 30px;
        --icon-size: 20px;
      }

      *[slim] .volume-level {
        display: none;
      }

      .volume {
        display: flex;
        flex: 1;
      }

      .volume-slider {
        flex: 1;
        padding-right: 0.6rem;
      }

      *[slim] .volume-slider {
        display: flex;
        align-items: center;
      }

      .volume-level {
        font-size: calc(var(--sonos-font-size, 1rem) * 0.75);
        display: flex;
      }

      .percentage {
        flex: 2;
      }

      .percentage,
      .percentage-slim {
        font-weight: bold;
        align-self: center;
      }

      *[hide] {
        display: none;
      }

      sonos-icon-button {
        height: 40px;
        align-self: start;
      }

      .volume-step-button {
        flex-shrink: 0;
      }
    `;
  }
}
function numberFromEvent(e: Event) {
  return Number.parseInt((e?.target as HTMLInputElement)?.value);
}

customElements.define('sonos-volume', Volume);
