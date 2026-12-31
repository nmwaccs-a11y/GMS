export const THEME_KEY = 'gms-theme';

/** Runs in the page's head, before anything is drawn, so a dark page never flashes white while it loads. */
export const THEME_SCRIPT = `try{if(localStorage.getItem('${THEME_KEY}')==='dark')document.documentElement.classList.add('dark')}catch(e){}`;
