(function () {
  document.querySelectorAll('[data-oz-store-nav="true"]').forEach(function (nav) {
    var burger = nav.querySelector('[data-oz-snav-burger="true"]');
    if (burger) {
      burger.addEventListener('click', function () {
        nav.classList.toggle('is-mobile-open');
      });
    }
    var dd = nav.querySelector('[data-oz-snav-dd="true"]');
    var ddBtn = nav.querySelector('[data-oz-snav-dd-btn="true"]');
    if (dd && ddBtn) {
      ddBtn.addEventListener('click', function (e) {
        e.preventDefault();
        var open = dd.classList.toggle('is-open');
        ddBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
    }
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
