import { svg } from './dom';

const PATHS = {
  phone: 'M7 3h10v18H7zM11 18h2', close: 'M6 6l12 12M18 6 6 18', snap: 'M6 4v8a6 6 0 0 0 12 0V4h-4v8a2 2 0 0 1-4 0V4zM6 8h4M14 8h4',
  layers: 'M12 3l9 5-9 5-9-5zM3 12.500l9 5 9-5M3 17l9 5 9-5', link: 'M10 14a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 6 6l1-1',
  move: 'M12 3v18M3 12h18M12 3L9.500 5.500M12 3l2.500 2.500M12 21l-2.500-2.500M12 21l2.500-2.500M3 12l2.500-2.500M3 12l2.500 2.500M21 12l-2.500-2.500M21 12l-2.500 2.500', rotate: 'M20 12a8 8 0 1 1-2.500-5.800M20 3v4.500h-4.500', scale: 'M4 14v6h6M20 10V4h-6M4 20L20 4', camera: 'M3 7h12v10H3zM15 10.500l6-3.500v10l-6-3.500',
  points: 'M5 19h.01M19 19h.01M5 5h.01M19 5h.01M12 12h.01M5 5h14v14H5z', edges: 'M5 5v14M5 5h.01M19 5h.01M19 19h.01M5 19h.01', faces: 'M5 5h14v14H5zM5 12L12 5M5 19L19 5M12 19l7-7',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  aim: 'M12 3v5M12 16v5M3 12h5M16 12h5M12 7.500a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9', bolt: 'M13 3L5 14h6l-1 7 8-11h-6z',
  sparkle: 'M11 3l1.900 5.600L18.500 10.500l-5.600 1.900L11 18l-1.900-5.600L3.500 10.500l5.600-1.900zM18.500 15.500l.9 2.100 2.100.9-2.100.9-.9 2.100-.9-2.100-2.100-.9 2.100-.9z', transition: 'M3 5h11v14H3zM14 8h7v11H10M14 5L3 19', shapes: 'M4 13h7v7H4zM17.500 12.500a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM12 3l4.500 7h-9z', cube: 'M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9',
  palette: 'M12 3a9 9 0 1 0 0 18c1.500 0 2-1 1.500-2.200-.6-1.500.4-2.800 2-2.800H18a3 3 0 0 0 3-3c0-5.500-4-10-9-10zM8 10h.01M12 7.500h.01M16 10h.01', note: 'M9 18V5l11-2v13M9 18a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0zM20 16a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0z',
  template: 'M4 4h16v6H4zM4 14h7v6H4zM15 14h5v6h-5z', plug: 'M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4', mixer: 'M6 4v16M12 4v16M18 4v16M4 15h4M10 8h4M16 13h4', agent: 'M12 3v3M5 8h14v11H5zM9 13h.01M15 13h.01M9.500 16h5M2.500 12v3M21.500 12v3', scissors: 'M4 4l16 16M20 4L4 20', picker: 'M14 6l4 4M12 8l4 4-8 8H4v-4zM15 5l2-2 4 4-2 2z',
  captions: 'M3 5h18v14H3zM7 11h4M13 11h4M7 15h7', compare: 'M12 3v18M4 6h5v12H4zM15 6h5v12h-5z', up: 'M6 15l6-6 6 6', down: 'M6 9l6 6 6-6', speed: 'M4 18a9 9 0 1 1 16 0M12 14l4-5', layer: 'M12 4l9 5-9 5-9-5zM3 14l9 5 9-5',
  search: 'M10.500 4a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13M15.500 15.500L21 21',
  disk: 'M4 6a8 3 0 0 0 16 0a8 3 0 0 0-16 0M4 6v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0',
  undo: 'M4 9h10a5 5 0 0 1 0 10h-3M4 9l4-4M4 9l4 4', redo: 'M20 9H10a5 5 0 0 0 0 10h3M20 9l-4-4M20 9l-4 4',
  play: 'M7 4.5v15l12-7.5z', pause: 'M8 5v14M16 5v14', start: 'M6 5v14M19 5.5 9.5 12l9.5 6.5z', end: 'M18 5v14M5 5.5l9.5 6.5L5 18.5z',
  split: 'M12 3v18M8 8l-4 4 4 4M16 8l4 4-4 4', flip: 'M3 12h18M7 8.5V4h10v4.5M7 15.5V20h10v-4.5', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1', text: 'M5 6V4h14v2M12 4v16M9 20h6', plus: 'M12 5v14M5 12h14',
  silence: 'M3 12h2M7 9v6M11 5v14M15 12h2M19 12h2', sound: 'M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11',
  mute: 'M4 9v6h4l5 4V5L8 9zM16.5 9.5l5 5M21.5 9.5l-5 5', eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  hidden: 'M4 4l16 16M9.5 6A9.6 9.6 0 0 1 12 5.5c6 0 9.500 6.500 9.500 6.500a17 17 0 0 1-3 3.700M6 8a17 17 0 0 0-3.500 4S6 18.500 12 18.500a9 9 0 0 0 3.500-.7',
  detach: 'M4 4h16v7H4zM5 17v2M9 15v6M13 16v4M17 14v7', marker: 'M7 3h10v12l-5 5-5-5z', open: 'M3 6h6l2 2h10v11H3z',
  more: 'M12 5.500h.01M12 12h.01M12 18.500h.01', share: 'M12 15V4M8 7.500 12 3.500l4 4M5 12v8h14v-8', home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  layout: 'M3 4h18v16H3zM9 4v16M9 14h12', full: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', cloud: 'M7 18a4 4 0 0 1-.6-7.950A6 6 0 0 1 18 9a4.500 4.500 0 0 1-.5 9zM12 17v-6M9.500 13.500 12 11l2.500 2.500', stack: 'M12 3l8 4-8 4-8-4zM12 14v7M8.500 17.500h7', film: 'M4 4h16v16H4zM8 4v16M16 4v16M4 9h4M4 15h4M16 9h4M16 15h4',
  save: 'M12 4v11M7.500 10.500 12 15l4.500-4.500M4 19h16', file: 'M6 3h8l4 4v14H6zM14 3v4h4', key: 'M12 4l8 8-8 8-8-8z', folder: 'M12 19V8M7.500 12.500 12 8l4.500 4.500M4 5h16',
};
export type IconName = keyof typeof PATHS;

export const icon = (name: IconName) => svg('svg', {
  viewBox: '0 0 24 24', width: 18, height: 18, fill: 'none', stroke: 'currentColor',
  'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true',
}, svg('path', { d: PATHS[name] }));
