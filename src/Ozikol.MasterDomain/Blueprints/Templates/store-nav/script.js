(function () {
  document.querySelectorAll('[data-oz-store-nav="true"]').forEach(function (nav) {
    var burger = nav.querySelector('[data-oz-snav-burger="true"]');
    if (burger) {
      burger.addEventListener('click', function (e) {
        e.stopPropagation();
        var isOpen = nav.classList.toggle('is-mobile-open');
        burger.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      });
    }

    // Mobile & click-to-toggle support for all CMS dropdowns (Product, Service, etc.)
    nav.querySelectorAll('.oz-snav-dropdown').forEach(function (ddItem) {
      var trigger = ddItem.querySelector(':scope > .oz-snav-dd-trigger, :scope > .oz-snav-link');
      var subPanel = ddItem.querySelector(':scope > .oz-snav-submenu, :scope > .oz-snav-mega');
      if (!trigger || !subPanel) return;

      trigger.addEventListener('click', function (e) {
        var isMobile = window.matchMedia('(max-width: 960px)').matches;
        var isButton = trigger.tagName === 'BUTTON';
        if (isButton || isMobile) {
          e.preventDefault();
          var open = ddItem.classList.toggle('is-open');
          trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
        }
      });
    });

    // Close mobile drawer when clicking outside the header
    document.addEventListener('click', function (evt) {
      if (nav.classList.contains('is-mobile-open') && !nav.contains(evt.target)) {
        nav.classList.remove('is-mobile-open');
        if (burger) burger.setAttribute('aria-expanded', 'false');
      }
    });

    var prof = nav.querySelector('[data-oz-profile-menu="true"]');
    var profBtn = nav.querySelector('[data-oz-profile-btn="true"]');
    if (prof && profBtn) {
      profBtn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        var open = prof.classList.toggle('is-open');
        profBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
      document.addEventListener('click', function (evt) {
        if (!prof.contains(evt.target)) {
          prof.classList.remove('is-open');
          profBtn.setAttribute('aria-expanded', 'false');
        }
      });
    }
  });
})();
