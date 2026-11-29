// Small progressive enhancements shared by every page: copy buttons, the docs
// sidebar toggle on small screens and the "on this page" highlight.
(() => {
    document.addEventListener('click', async (e) => {
        const button = e.target.closest('[data-copy]');
        if (!button) return;
        const text = button.dataset.copy || button.parentElement.querySelector('code')?.innerText || '';
        try {
            await navigator.clipboard.writeText(text.trim());
            const label = button.textContent;
            button.textContent = 'Copied';
            setTimeout(() => { button.textContent = label; }, 1400);
        } catch {
            button.textContent = 'Press Ctrl+C';
        }
    });

    const toggle = document.querySelector('[data-menu-toggle]');
    const sidebar = document.getElementById('sidebar');
    toggle?.addEventListener('click', () => {
        const open = sidebar.classList.toggle('is-open');
        toggle.setAttribute('aria-expanded', String(open));
    });

    const links = [...document.querySelectorAll('.toc a')];
    if (links.length && 'IntersectionObserver' in window) {
        const byId = new Map(links.map((a) => [a.hash.slice(1), a]));
        const io = new IntersectionObserver((entries) => {
            for (const entry of entries) {
                if (!entry.isIntersecting) continue;
                links.forEach((a) => a.classList.remove('is-active'));
                byId.get(entry.target.id)?.classList.add('is-active');
            }
        }, { rootMargin: '0px 0px -70% 0px' });
        byId.forEach((_, id) => { const el = document.getElementById(id); if (el) io.observe(el); });
    }
})();
