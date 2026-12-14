import { css } from 'lit';

export const playerSectionStyles = css`
  .container {
    position: relative;
    display: grid;
    grid-template-columns: 100%;
    grid-template-rows: min-content auto min-content;
    grid-template-areas:
      'header'
      'artwork'
      'controls';
    min-height: 100%;
    background-position: center;
    background-repeat: no-repeat;
    background-size: cover;
  }

  .container.blurred-background {
    background: none;
    isolation: isolate;
    overflow: hidden;
  }

  .container.blurred-background::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background-image: var(--blur-background-image);
    background-position: center;
    background-repeat: no-repeat;
    background-size: cover;
    filter: blur(var(--blur-amount));
    transform: scale(1.1);
    z-index: -1;
  }

  .header {
    grid-area: header;
    margin: 0.75rem 1.25rem;
    padding: 0.5rem;
    position: relative;
  }

  .controls {
    grid-area: controls;
    overflow-y: auto;
    margin: 0.25rem;
    padding: 0.5rem;
    position: relative;
  }

  .artwork {
    grid-area: artwork;
    align-self: center;
    flex-grow: 1;
    flex-shrink: 0;
    width: 100%;
    height: 100%;
    min-height: 5rem;
    background-position: center;
    background-repeat: no-repeat;
    background-size: contain;
    position: relative;
  }

  .container.cover-card::after {
    content: '';
    position: absolute;
    inset: 0;
    background-color: var(--background-overlay-color, rgba(var(--rgb-card-background-color), var(--background-opacity, 0.9)));
    pointer-events: none;
  }

  .container.cover-card .header {
    margin: 0;
    padding: 1rem 1.75rem 0.5rem;
    z-index: 1;
  }

  .container.cover-card .controls {
    margin: 0;
    padding: 0.5rem 0.75rem 1rem;
    z-index: 1;
  }

  .container.cover-card .artwork {
    z-index: 1;
  }

  .container.cover-card *[background] {
    background-color: transparent;
    border-radius: 0;
  }

  .container.extend-to-footer {
    height: calc(100% + var(--footer-height, 5rem));
    min-height: calc(100% + var(--footer-height, 5rem));
    padding-bottom: var(--footer-height, 5rem);
    box-sizing: border-box;
    grid-template-rows: min-content minmax(0, 1fr) min-content;
  }

  [hidden] {
    display: none !important;
  }

  *[background] {
    background-color: var(--background-overlay-color, rgba(var(--rgb-card-background-color), var(--background-opacity, 0.9)));
    border-radius: 10px;
  }
`;
