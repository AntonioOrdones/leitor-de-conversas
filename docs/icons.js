'use strict';

// Small hand-drawn path icons. No external font, network request or icon kit.
const glyph = (() => {
  const paths = {
    back: 'M15 4l-8 8 8 8',
    right: 'M9 5l7 7-7 7',
    close: 'M5 5l14 14M5 19L19 5',
    down: 'M5 9l7 7 7-7', up: 'M5 15l7-7 7 7',
    search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0m-2 5.5 5 5',
    photo: 'M5 3.5h14q2 0 2 2v13q0 2-2 2H5q-2 0-2-2v-13q0-2 2-2ZM3 16l5-5 4 4 3-3 6 6M17 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0Z',
    calendar: 'M5 4.5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2v-12q0-2 2-2ZM7.5 2v5m9-5v5M3 9.5h18M8 14h.1m3.9 0h.1m3.9 0h.1M8 17h.1m3.9 0h.1',
    plus: 'M12 3v18M3 12h18',
    star: 'M12 2.5 15 9l7 .8-5.2 4.9 1.4 6.8-6.2-3.4-6.2 3.4 1.4-6.8L2 9.8 9 9Z',
    file: 'M5 2.5h9l5 5v14H5zM14 3v5h5m-11 5h8m-8 4h6',
    audio: 'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0ZM5 10v2a7 7 0 0 0 14 0v-2M12 19v3',
    play: 'M7 4 20 12 7 20Z', pause: 'M7 5h3v14H7zM14 5h3v14h-3z',
    video: 'M4 5h10q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2Zm12 5 6-4v12l-6-4',
    call: 'M6.5 2.5H4c-1.4 0-2.1 1.5-1.6 4.2C3.7 14 10 20.3 17.4 21.5c2.4.4 4.1-.3 4.1-1.7v-2.5l-5.3-3-2.5 2.4a16 16 0 0 1-6.5-6.4l2.4-2.6z',
    copy: 'M9 8h10q2 0 2 2v10q0 2-2 2H9q-2 0-2-2V10q0-2 2-2ZM3 16V4q0-2 2-2h10',
    ban: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM6 6l12 12',
    downfile: 'M12 2v13m-5-5 5 5 5-5M4 15v5h16v-5',
    info: 'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0ZM12 11v6M12 7v.3',
    lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
    check: 'M3 12l6 6L21 5',
    select: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM7 12l3.5 3.5L17 9',
    box: 'M3 4h18v5H3zM5 9v11h14V9m-10 4h6',
    bubble: 'M4 3h16q2 0 2 2v11q0 2-2 2H10l-6 4v-4q-2 0-2-2V5q0-2 2-2ZM7 8.5h10m-10 4h6',
    first: 'M4 4h16M12 21V8m-6 6 6-6 6 6',
    last: 'M4 20h16M12 3v13m-6-6 6 6 6-6',
    link: 'M9 15 15 9M10 7l3-3a5 5 0 0 1 7 7l-3 3m-3 3-3 3a5 5 0 0 1-7-7l3-3',
    arrow: 'M10 5 3 12l7 7M3 12h12q6 0 6 7',
    moon: 'M20.7 15A9.5 9.5 0 0 1 9 3.3 9.2 9.2 0 1 0 20.7 15Z',
    sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
    print: 'M6 9V3h12v6M6 17H2V9h20v8h-4M6 14h12v7H6zM18 12h.5',
    external: 'M14 3h7v7m0-7L10 14M10 5H4v15h15v-6',
    zoom: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0m-2 5.5 5 5M7 10.5h7M10.5 7v7',
    more: 'M5 12h.1m6.9 0h.1m6.9 0h.1',
    folder: 'M2 6q0-2 2-2h6l2 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2Z',
    size: 'M3 9V3h6m6 0h6v6m0 6v6h-6M9 21H3v-6',
  };
  return (name, size = 23, solid = false) => {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    const path = document.createElementNS(NS, 'path');
    for (const [key, value] of Object.entries({
      viewBox: '0 0 24 24', width: size, height: size, fill: solid ? 'currentColor' : 'none',
      stroke: 'currentColor', 'stroke-width': name === 'more' ? 3.8 : 1.8,
      'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true',
    })) svg.setAttribute(key, value);
    path.setAttribute('d', paths[name]);
    svg.append(path);
    return svg;
  };
})();
