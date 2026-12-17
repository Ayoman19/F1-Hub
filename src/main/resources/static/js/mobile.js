// Phones and tablets only: the top nav's row of links folds into a menu button (mobile.css lays it out).
// On a mouse-and-keyboard screen this does nothing at all.
(() => {
    if (!matchMedia('(pointer: coarse)').matches) return;
    const nav = document.querySelector('.navbar'), list = nav && nav.querySelector('ul');
    if (!list) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'nav-toggle';
    btn.setAttribute('aria-label', 'Menu');
    btn.setAttribute('aria-expanded', 'false');
    list.id = list.id || 'siteNav';
    btn.setAttribute('aria-controls', list.id);
    btn.innerHTML = '<span></span><span></span><span></span>';
    list.before(btn);
    const open = on => { nav.classList.toggle('open', on); btn.setAttribute('aria-expanded', String(on)); };
    btn.addEventListener('click', () => open(!nav.classList.contains('open')));
    list.addEventListener('click', e => { if (e.target.closest('a')) open(false); });
    document.addEventListener('click', e => { if (!nav.contains(e.target)) open(false); });
    window.addEventListener('keydown', e => { if (e.key === 'Escape') open(false); });
    window.addEventListener('pageshow', () => open(false));
})();
