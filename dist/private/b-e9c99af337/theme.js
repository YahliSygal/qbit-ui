// Sets the theme before the page is drawn, so it never flashes. Not a module on purpose: those run too late.
'use strict';
try {
  var theme = JSON.parse(localStorage.getItem('qbit-ui')).theme;
  document.querySelector('meta[name="color-scheme"]').content = { light: 'light', system: 'light dark' }[theme] || 'dark';
} catch (e) { /* nothing saved, or it's damaged: dark */ }
