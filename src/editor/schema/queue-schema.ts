export const QUEUE_SCHEMA = [
  {
    name: 'title',
    type: 'string',
  },
  {
    name: 'hideActivePlayerName',
    selector: { boolean: {} },
  },
  {
    name: 'itemBackgroundColor',
    type: 'string',
  },
  {
    name: 'itemTextColor',
    type: 'string',
  },
  {
    name: 'selectedItemBackgroundColor',
    type: 'string',
  },
  {
    name: 'selectedItemTextColor',
    type: 'string',
  },
  {
    name: 'showDeleteButton',
    selector: { boolean: {} },
  },
  {
    name: 'showItemControls',
    selector: { boolean: {} },
  },
  {
    name: 'twoLineItems',
    selector: { boolean: {} },
  },
];
