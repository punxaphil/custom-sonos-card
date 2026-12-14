import { html, LitElement, nothing } from 'lit';
import { property, state } from 'lit/decorators.js';
import Store from '../../model/store';
import { playerSectionStyles } from './player-section.styles';
import { findArtworkOverride, getArtworkImage, getArtworkStyle, getBackgroundImage, getBackgroundImageUrl } from './player-artwork-utils';
import './player-controls';
import './player-header';
import './player-progress';
import '../../components/volume';

export class Player extends LitElement {
  @property({ attribute: false }) store!: Store;
  @state() private resolvedImageUrl?: string;
  @state() private imageLoaded = false;
  private lastTemplateUrl?: string;
  private templateUnsubscribe?: () => void;
  private templateGeneration = 0;
  private lastCheckedImageUrl?: string;
  private lastExtendToFooter = false;

  render() {
    this.resolveTemplateImageUrlIfNeeded();
    this.preloadImageIfNeeded();
    const {
      artworkAsBackgroundBlur: blurAmount = 0,
      artworkAsBackground: artworkAsBackgroundConfig,
      controlsAndHeaderBackgroundOpacity: backgroundOpacity = 0.9,
      backgroundOverlayColor: overlayColor,
      hideArtwork: hideArtworkConfig,
      controlsMargin,
      hideHeader,
      hideControls,
    } = this.store.config.player ?? {};
    const hasRealArtwork = getArtworkImage(this.store, this.resolvedImageUrl).entityImage && this.imageLoaded;
    const artworkAsBackground = (!!artworkAsBackgroundConfig || blurAmount > 0) && hasRealArtwork;
    const opacityStyle = `--background-opacity: ${backgroundOpacity}${overlayColor ? `; --background-overlay-color: ${overlayColor}` : ''}`;
    const containerStyle = artworkAsBackground
      ? blurAmount > 0
        ? `--blur-background-image: ${getBackgroundImageUrl(this.store, this.imageLoaded, this.resolvedImageUrl)}; --blur-amount: ${blurAmount}px; ${opacityStyle}`
        : `${getBackgroundImage(this.store, this.imageLoaded, this.resolvedImageUrl)}; ${opacityStyle}`
      : '';
    const hideArtwork = (artworkAsBackground && !blurAmount) || !!hideArtworkConfig;
    const artworkBackgroundConfig = typeof artworkAsBackgroundConfig === 'object' ? artworkAsBackgroundConfig : {};
    const fullWidth = !!artworkBackgroundConfig.controlsAndHeaderFullWidthBackground && artworkAsBackground;
    const controlsMarginStyle = controlsMargin && !fullWidth ? `margin: ${controlsMargin}` : '';
    const sections = this.store.config.sections;
    const showFooter = !sections || sections.length > 1;
    const extendToFooter = !!artworkBackgroundConfig.extendToFooter && artworkAsBackground && showFooter;
    const footerHeight = this.store.config.footerHeight || 5;
    const containerClass = [
      'container',
      blurAmount > 0 ? 'blurred-background' : '',
      fullWidth ? 'full-width-background' : '',
      extendToFooter ? 'extend-to-footer' : '',
    ]
      .filter(Boolean)
      .join(' ');
    const extendStyle = extendToFooter ? `--footer-height: ${footerHeight}rem;` : '';
    const fullContainerStyle = [containerStyle, extendStyle].filter(Boolean).join('; ');
    return html`
      <div class=${containerClass} style=${fullContainerStyle || nothing}>
        <sonos-player-header class="header" background=${artworkAsBackground || nothing} .store=${this.store} ?hidden=${!!hideHeader}></sonos-player-header>
        <div class="artwork" ?hidden=${hideArtwork} style=${getArtworkStyle(this.store, this.imageLoaded, this.resolvedImageUrl)}></div>
        <sonos-player-controls
          class="controls"
          background=${artworkAsBackground || nothing}
          .store=${this.store}
          ?hidden=${!!hideControls}
          style=${controlsMarginStyle || nothing}
        ></sonos-player-controls>
      </div>
    `;
  }

  static get styles() {
    return playerSectionStyles;
  }

  private preloadImageIfNeeded() {
    const imageUrl = getArtworkImage(this.store, this.resolvedImageUrl)?.entityImage;
    if (imageUrl === this.lastCheckedImageUrl) {
      return;
    }
    this.lastCheckedImageUrl = imageUrl;
    if (!imageUrl) {
      this.imageLoaded = false;
      return;
    }
    const img = new Image();
    img.onload = () => {
      if (this.lastCheckedImageUrl === imageUrl) {
        this.imageLoaded = true;
      }
    };
    img.onerror = () => {
      if (this.lastCheckedImageUrl === imageUrl) {
        this.imageLoaded = false;
      }
    };
    img.src = imageUrl;
  }

  updated() {
    const extendToFooter = !!this.shadowRoot?.querySelector('.container.extend-to-footer');
    if (extendToFooter !== this.lastExtendToFooter) {
      this.lastExtendToFooter = extendToFooter;
      this.dispatchEvent(new CustomEvent('artwork-background-extended', { detail: { extended: extendToFooter }, bubbles: true, composed: true }));
    }
  }

  connectedCallback() {
    super.connectedCallback();
    this.requestUpdate();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.unsubscribeTemplate();
  }

  private unsubscribeTemplate() {
    this.templateGeneration++;
    this.templateUnsubscribe?.();
    this.templateUnsubscribe = undefined;
    this.lastTemplateUrl = undefined;
  }

  private resolveTemplateImageUrlIfNeeded() {
    if (!this.isConnected) {
      return;
    }
    const override = findArtworkOverride(this.store, this.store.activePlayer.attributes.entity_picture);
    const templateUrl = override?.imageUrl?.includes('{{') ? override.imageUrl : undefined;
    if (!templateUrl) {
      if (this.lastTemplateUrl !== undefined) {
        this.unsubscribeTemplate();
        this.resolvedImageUrl = undefined;
      }
      return;
    }
    if (this.lastTemplateUrl === templateUrl) {
      return;
    }
    // Keep the render_template subscription open while this override is
    // active so the artwork follows the entities the template reads,
    // instead of rendering once and keeping the first result (#909).
    this.unsubscribeTemplate();
    this.lastTemplateUrl = templateUrl;
    const generation = this.templateGeneration;
    this.store.hassService
      .subscribeTemplate<string>(templateUrl, (result) => {
        if (generation === this.templateGeneration && this.lastTemplateUrl === templateUrl) {
          this.resolvedImageUrl = result;
        }
      })
      .then((unsubscribe) => {
        if (generation === this.templateGeneration && this.lastTemplateUrl === templateUrl) {
          this.templateUnsubscribe = unsubscribe;
        } else {
          unsubscribe();
        }
      })
      .catch(() => {
        if (generation === this.templateGeneration) {
          this.resolvedImageUrl = undefined;
        }
      });
  }
}
