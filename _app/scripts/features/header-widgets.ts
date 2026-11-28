import { setExpanded } from '../lib/dom';

export const nav = {
  init(): void {
    const toggle = document.querySelector<HTMLButtonElement>('.nav-toggle');
    const menu = document.querySelector<HTMLElement>('.site-nav');

    if (!toggle || !menu) return;

    const openLabel = toggle.dataset.labelOpen || toggle.getAttribute('aria-label') || '';
    const closeLabel = toggle.dataset.labelClose || openLabel;
    const firstLink = menu.querySelector<HTMLAnchorElement>('a[href]');

    const setNavOpen = (isOpen: boolean) => {
      setExpanded(toggle, isOpen);
      toggle.setAttribute('aria-label', isOpen ? closeLabel : openLabel);
      menu.classList.toggle('active', isOpen);
    };

    toggle.addEventListener('click', () => {
      const isOpen = !menu.classList.contains('active');
      setNavOpen(isOpen);
      if (isOpen) firstLink?.focus();
    });

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !menu.classList.contains('active') || !toggle.getClientRects().length) return;
      event.stopPropagation();
      toggle.focus();
      setNavOpen(false);
    };

    const handleFocusOut = (event: FocusEvent) => {
      const next = event.relatedTarget;
      if (menu.classList.contains('active') && next instanceof Node && next !== toggle && !menu.contains(next)) {
        setNavOpen(false);
      }
    };

    toggle.addEventListener('keydown', handleEscape);
    menu.addEventListener('keydown', handleEscape);
    toggle.addEventListener('focusout', handleFocusOut);
    menu.addEventListener('focusout', handleFocusOut);
  },
};

export const langMenu = {
  init(): void {
    const languageSwitch = document.querySelector<HTMLElement>('.lang-switch');
    if (!languageSwitch) return;

    const trigger = languageSwitch.querySelector<HTMLButtonElement>('.lang-trigger')!;
    const menu = languageSwitch.querySelector<HTMLElement>('.lang-menu')!;
    menu.inert = true;

    const setOpen = (isOpen: boolean) => {
      menu.classList.toggle('active', isOpen);
      menu.inert = !isOpen;
      setExpanded(trigger, isOpen);
    };

    trigger.addEventListener('click', () => setOpen(!menu.classList.contains('active')));

    document.addEventListener('click', (event) => {
      if (!event.composedPath().includes(languageSwitch)) setOpen(false);
    });

    languageSwitch.addEventListener('focusout', (event) => {
      if (!(event.relatedTarget instanceof Node) || !languageSwitch.contains(event.relatedTarget)) setOpen(false);
    });

    languageSwitch.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !menu.classList.contains('active')) return;
      event.stopPropagation();
      trigger.focus({ preventScroll: true });
      setOpen(false);
    });
  },
};
