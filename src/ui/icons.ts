import { svg } from './dom';

const PATHS = {
  sparkle: 'M11 3l1.900 5.600L18.500 10.500l-5.600 1.900L11 18l-1.900-5.600L3.500 10.500l5.600-1.900zM18.500 15.500l.9 2.100 2.100.9-2.100.9-.9 2.100-.9-2.100-2.100-.9 2.100-.9z', transition: 'M3 5h11v14H3zM14 8h7v11H10M14 5L3 19', cube: 'M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9',
  palette: 'M12 3a9 9 0 1 0 0 18c1.500 0 2-1 1.500-2.200-.6-1.500.4-2.800 2-2.800H18a3 3 0 0 0 3-3c0-5.500-4-10-9-10zM8 10h.01M12 7.500h.01M16 10h.01', note: 'M9 18V5l11-2v13M9 18a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0zM20 16a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0z',
  template: 'M4 4h16v6H4zM4 14h7v6H4zM15 14h5v6h-5z', plug: 'M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4', mixer: 'M6 4v16M12 4v16M18 4v16M4 15h4M10 8h4M16 13h4', agent: 'M12 3v3M5 8h14v11H5zM9 13h.01M15 13h.01M9.500 16h5M2.500 12v3M21.500 12v3', scissors: 'M4 4l16 16M20 4L4 20', picker: 'M14 6l4 4M12 8l4 4-8 8H4v-4zM15 5l2-2 4 4-2 2z',
  captions: 'M3 5h18v14H3zM7 11h4M13 11h4M7 15h7', compare: 'M12 3v18M4 6h5v12H4zM15 6h5v12h-5z', up: 'M6 15l6-6 6 6', down: 'M6 9l6 6 6-6', speed: 'M4 18a9 9 0 1 1 16 0M12 14l4-5', layer: 'M12 4l9 5-9 5-9-5zM3 14l9 5 9-5',
  undo: 'M4 9h10a5 5 0 0 1 0 10h-3M4 9l4-4M4 9l4 4', redo: 'M20 9H10a5 5 0 0 0 0 10h3M20 9l-4-4M20 9l-4 4',
  play: 'M7 4.5v15l12-7.5z', pause: 'M8 5v14M16 5v14', start: 'M6 5v14M19 5.5 9.5 12l9.5 6.5z', end: 'M18 5v14M5 5.5l9.5 6.5L5 18.5z',
  split: 'M12 3v18M8 8l-4 4 4 4M16 8l4 4-4 4', flip: 'M3 12h18M7 8.5V4h10v4.5M7 15.5V20h10v-4.5', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1', text: 'M5 6V4h14v2M12 4v16M9 20h6', plus: 'M12 5v14M5 12h14',
  silence: 'M3 12h2M7 9v6M11 5v14M15 12h2M19 12h2', sound: 'M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11',
  mute: 'M4 9v6h4l5 4V5L8 9zM16.5 9.5l5 5M21.5 9.5l-5 5', eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  hidden: 'M4 4l16 16M9.5 6A9.6 9.6 0 0 1 12 5.5c6 0 9.500 6.500 9.500 6.500a17 17 0 0 1-3 3.700M6 8a17 17 0 0 0-3.500 4S6 18.500 12 18.500a9 9 0 0 0 3.500-.7',
  detach: 'M4 4h16v7H4zM5 17v2M9 15v6M13 16v4M17 14v7', marker: 'M7 3h10v12l-5 5-5-5z', open: 'M3 6h6l2 2h10v11H3z',
  save: 'M12 4v11M7.500 10.500 12 15l4.500-4.500M4 19h16', file: 'M6 3h8l4 4v14H6zM14 3v4h4', key: 'M12 4l8 8-8 8-8-8z', folder: 'M12 19V8M7.500 12.500 12 8l4.500 4.500M4 5h16',
};
export type IconName = keyof typeof PATHS;

export const icon = (name: IconName) => svg('svg', {
  viewBox: '0 0 24 24', width: 18, height: 18, fill: 'none', stroke: 'currentColor',
  'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true',
}, svg('path', { d: PATHS[name] }));
