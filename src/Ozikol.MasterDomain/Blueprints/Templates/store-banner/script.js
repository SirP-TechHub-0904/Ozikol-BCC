(function () {
  document.querySelectorAll('[data-oz-copy-coupon]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var code = btn.getAttribute('data-oz-copy-coupon') || '';
      if (!code) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(code);
      }
      var hint = btn.querySelector('.oz-sbanner-coupon-hint');
      if (hint) {
        var prev = hint.textContent;
        hint.textContent = 'Copied!';
        setTimeout(function () { hint.textContent = prev; }, 1800);
      }
    });
  });
})();
