/**
 * The credit for OaKDuO, who built this ERP: on every printed page, the sign-in screen and the side menu.
 * The shapes are the brand kit's own, in the heavier cut it gives for small sizes. Do not redraw them by hand.
 */
export const OAKDUO_RINGS = 'M-6.5 81.56L-6.53 58.06A2.01 2.01 0 0 0 -8.37 56.38A57.01 57.01 0 0 1 -7.9 -56.48A2 2 0 0 0 -6.5 -58.38L-6.53 -81.88A2 2 0 0 0 -8.71 -83.55A83.98 83.98 0 0 0 -8.38 83.55A2 2 0 0 0 -6.5 81.56Z';
export const OAKDUO_LEAF = 'M6.5 -81.56L6.53 69.09A2 2 0 0 0 8.82 70.74L40.27 65.54A20.03 20.03 0 0 0 52.36 34.45A9 9 0 0 1 56.91 21.62L64.58 18.59A29.01 29.01 0 0 0 42.2 -34.94A9 9 0 0 1 30.92 -46.15A41.55 41.55 0 0 0 32.57 -52.19A26.97 26.97 0 0 0 13.61 -82.89A51.3 51.3 0 0 0 8.31 -83.55A2 2 0 0 0 6.5 -81.56Z';
/** Already scaled and placed beside the mark, as the brand kit sets it. */
export const OAKDUO_WORD = 'M200.89 33.51A47.38 47.38 0 1 0 185.51 43.77A47.38 47.38 0 0 0 200.89 33.51ZM197.52 9.95A31.74 31.74 0 1 1 199.04 -2.34A31.74 31.74 0 0 1 197.52 9.95ZM309.06 -46L309.06 46L324.7 46L324.7 -46L309.06 -46ZM344.94 0L390.94 -46L368.4 -46L330.22 -7.82L330.22 7.82L368.4 46L390.94 46L344.94 0ZM399.22 -46L399.22 46L435.31 45.98A46 46 0 0 0 434.18 -46L399.22 -46ZM414.86 30.36L414.86 -30.36L435.29 -30.34A30.36 30.36 0 0 1 434.18 30.36L414.86 30.36ZM600.19 46.47A47.38 47.38 0 1 0 583.12 39.39A47.38 47.38 0 0 0 600.19 46.47ZM604.01 -31.27A31.74 31.74 0 1 1 592.46 -26.82A31.74 31.74 0 0 1 604.01 -31.27ZM293.42 46L293.42 -21.16L277.78 -21.16L277.78 -15.52A34.5 34.5 0 1 0 277.78 40.36L277.78 46L293.42 46ZM256.15 31.22A18.86 18.86 0 1 1 263.46 30.33A18.86 18.86 0 0 1 256.15 31.22ZM506.86 16.1L506.86 -21.16L491.22 -21.16L491.24 17.23A30.82 30.82 0 0 0 537.22 42.92L537.22 46L552.86 46L552.86 -21.16L537.22 -21.16L537.2 16.85A15.18 15.18 0 0 1 506.86 16.1Z';
/** The mark alone, and the mark with the name beside it. */
export const OAKDUO_MARK_BOX = '-84 -84 168 168';
export const OAKDUO_LOGO_BOX = '-84 -84 740.8 168';
export const OAKDUO_COLORS = { rings: '#e58a4c', leaf: '#0e2a22', word: '#0e2a22' };

export const MAKER_LINE = 'Developed by';
export const MAKER_PHONES = ['0322-7424012', '0343-2321098'];
export const MAKER_CONTACT = MAKER_PHONES.join('  ·  ');

/** The logo for white paper, written into the page so nothing is left to load when it is printed. */
export const OAKDUO_LOGO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${OAKDUO_LOGO_BOX}" role="img" aria-label="OaKDuO">`
  + `<path d="${OAKDUO_RINGS}" fill="${OAKDUO_COLORS.rings}"/><path d="${OAKDUO_LEAF}" fill="${OAKDUO_COLORS.leaf}"/>`
  + `<path d="${OAKDUO_WORD}" fill="${OAKDUO_COLORS.word}"/></svg>`;

/** The logo's width for a height, in any unit. */
export const oakduoWidth = (height: number) => height * 740.8 / 168;
