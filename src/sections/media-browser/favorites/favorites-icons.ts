import { css, html, LitElement, nothing } from 'lit';
import { property } from 'lit/decorators.js';
import Store from '../../../model/store';
import { FavoritesConfig, MediaBrowserConfig, MediaPlayerItem } from '../../../types';
import { customEvent } from '../../../utils/utils';
import { MEDIA_ITEM_SELECTED, mediaItemTitleStyle } from '../../../constants';
import { styleMap } from 'lit-html/directives/style-map.js';
import { mediaGridCardStyles, renderMediaGridCard } from '../utils';
import { getFavoriteItems } from './favorites-utils';
import { browseItemDisplay } from '../../../utils/media-browse-utils';
import './favorite-type-header';

export class FavoritesIcons extends LitElement {
  @property({ attribute: false }) store!: Store;
  @property({ attribute: false }) items!: MediaPlayerItem[];

  render() {
    const mediaBrowserConfig: MediaBrowserConfig = this.store.config.mediaBrowser ?? {};
    const favoritesConfig: FavoritesConfig = this.store.config.mediaBrowser?.favorites ?? {};

    const items = getFavoriteItems(this.items, this.store.config);
    const options = { twoLineItems: mediaBrowserConfig.twoLineItems, showProvider: mediaBrowserConfig.showProvider };
    const displays = items.map((item) => browseItemDisplay(item, options));
    const showSubtitleRow = !!options.twoLineItems && displays.some((d) => d.subtitle);
    const showProviderRow = !!options.showProvider && displays.some((d) => d.provider);
    return html`
      <div class="icons">
        ${items.map((item, index) => {
          const showTitle = !item.thumbnail || !favoritesConfig.hideTitleForThumbnailIcons;
          const thumbnailInset = favoritesConfig.iconPadding !== undefined ? `${favoritesConfig.iconPadding}rem` : undefined;
          const imageStyle = [
            thumbnailInset ? `top:${thumbnailInset};right:${thumbnailInset};bottom:${thumbnailInset};left:${thumbnailInset};` : '',
            item.thumbnail ? `background-image:url("${item.thumbnail}")` : '',
          ].join(' ');
          const titleStyle = styleMap({
            color: favoritesConfig.iconTitleColor ?? '',
            backgroundColor: favoritesConfig.iconTitleBackgroundColor ?? '',
          });
          return html`
            <sonos-favorite-type-header
              .store=${this.store}
              .favoriteType=${item.favoriteType}
              .previousType=${items[index - 1]?.favoriteType}
            ></sonos-favorite-type-header>
            <div style=${this.buttonStyle(mediaBrowserConfig.itemsPerRow || 4)}>
              ${renderMediaGridCard({
                item,
                boxed: !!(options.twoLineItems || options.showProvider),
                onClick: () => this.dispatchEvent(customEvent(MEDIA_ITEM_SELECTED, item)),
                thumbnailContent: item.thumbnail
                  ? html`<div class="image" style=${imageStyle}></div>`
                  : html`<div class="image image-placeholder" style=${thumbnailInset ? imageStyle : ''}></div>`,
                titleContent: showTitle
                  ? html`<div class="title ${options.twoLineItems || options.showProvider ? 'bold-title' : ''}" style=${titleStyle}>
                        ${displays[index].title}
                      </div>
                      ${showSubtitleRow ? html`<div class="browse-subtitle">${displays[index].subtitle || '\u00a0'}</div>` : nothing}
                      ${showProviderRow ? html`<div class="browse-subtitle">${displays[index].provider || '\u00a0'}</div>` : nothing}`
                  : nothing,
                cardStyle: favoritesConfig.iconBorder ? `border:${favoritesConfig.iconBorder};` : '',
              })}
            </div>
          `;
        })}
      </div>
    `;
  }

  private buttonStyle(favoritesItemsPerRow: number) {
    const margin = `${this.store.config.mediaBrowser?.favorites?.iconMarginPercentage ?? 1}%`;
    const size = `calc(100% / ${favoritesItemsPerRow} - ${margin} * 2)`;
    return styleMap({
      width: size,
      margin: margin,
    });
  }

  static get styles() {
    return [
      mediaItemTitleStyle,
      mediaGridCardStyles,
      css`
        .icons {
          display: flex;
          flex-wrap: wrap;
        }

        .image-placeholder {
          background: var(--secondary-background-color);
        }

        .browse-subtitle {
          color: var(--secondary-text-color);
          font-size: calc(var(--sonos-font-size, 1rem) * 0.8);
          line-height: 1.4;
          min-height: 1.4em;
          padding: 0 8px;
          text-align: left;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .browse-subtitle:last-child {
          padding-bottom: 8px;
        }
      `,
    ];
  }
}

customElements.define('sonos-favorites-icons', FavoritesIcons);
