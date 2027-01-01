document.addEventListener('DOMContentLoaded', () => {
  const header = document.querySelector('.site-header');
  const menu = header?.querySelector('.site-menu');
  const toggle = header?.querySelector('.menu-toggle');
  const group = menu?.querySelector('.menu-work-group');
  const summary = group?.querySelector('summary');
  if (!menu || !toggle || !group || !summary) return;

  // main.js continues to own the mobile menu toggle.
  const closeMenu = () => {
    group.open = false;
    menu.classList.remove('open');
    toggle.setAttribute('aria-expanded', 'false');
  };

  toggle.addEventListener('click', () => {
    if (!menu.classList.contains('open')) group.open = false;
  });
  menu.addEventListener('click', event => {
    if (event.target.closest('a')) closeMenu();
  });
  document.addEventListener('click', event => {
    if (!header.contains(event.target)) closeMenu();
    else if (!group.contains(event.target) && event.target !== toggle) group.open = false;
  });
  document.addEventListener('focusin', event => {
    if (group.open && !group.contains(event.target)) group.open = false;
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (group.open) {
      group.open = false;
      summary.focus();
    } else if (menu.classList.contains('open')) {
      closeMenu();
      toggle.focus();
    }
  });
  const mobile = window.matchMedia('(max-width: 1180px)');
  mobile.addEventListener('change', closeMenu);
});