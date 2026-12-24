// Icons shared by the panel and the stage.
(function () {
  // Line icons, 24 by 24, drawn in the button's own color.
  const ICONS = {
    Admit: 'M5 12.5l4.5 4.5L19 7.5',
    Waitlist: 'M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 0 0 0-17M12 7.5V12l3 2',
    Reject: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
    Discuss: 'M4 5h16v11h-9l-4 3.5V16H4z',
    chair: 'M4 18.5h16M4.5 15L3.5 7l5 3.5L12 5l3.5 5.5l5-3.5l-1 8z',
    reveal: 'M2.5 12S6 5.5 12 5.5S21.5 12 21.5 12S18 18.5 12 18.5S2.5 12 2.5 12M12 9.2a2.8 2.8 0 1 0 0 5.6a2.8 2.8 0 0 0 0-5.6',
    again: 'M5 12a7 7 0 1 0 2.2-5.1M7.5 3v4.2h4.2',
    prev: 'M14.5 6l-6 6l6 6',
    next: 'M9.5 6l6 6l-6 6',
    down: 'M6 9.5l6 6l6-6',
    note: 'M4.5 19.5l1-4.2L16 4.8l3.2 3.2L8.7 18.5zM13.5 7.3l3.2 3.2',
    stage: 'M3.5 5h17v11.5h-17zM8.5 20h7',
    start: 'M8 5.5v13l10.5-6.5z',
    open: 'M9 5H5v14h14v-4M13 5h6v6M19 5l-8.5 8.5',
    Profile: 'M12 4a4 4 0 1 0 0 8a4 4 0 0 0 0-8M4.5 20a7.5 5.5 0 0 1 15 0',
    Scores: 'M5 19v-6M12 19V5M19 19v-9',
    'Financial aid': 'M3.5 9.5L12 4.5l8.5 5zM6 9.5V17M12 9.5V17M18 9.5V17M3.5 19.5h17',
    Notes: 'M4.5 19.5l1-4.2L16 4.8l3.2 3.2L8.7 18.5zM13.5 7.3l3.2 3.2',
    expand: 'M14 5h5v5M19 5l-6 6M10 19H5v-5M5 19l6-6',
    shrink: 'M19 10h-5V5M14 10l5.5-5.5M5 14h5v5M10 14l-5.5 5.5',
  };
  function icon(name) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', ICONS[name]);
    svg.append(path);
    return svg;
  }
  window.ACR_ICON = icon;
})();
