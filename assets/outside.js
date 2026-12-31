// Meet frames these pages, and the panel opens the sign-in page. Typed into a
// browser, each one shows the same short page saying where it works, instead of
// a sign-in button or an SDK error.
window.ACR_OUTSIDE = function (exempt, support, box) {
  if (exempt || window.top !== window) return false;
  const p = document.createElement('p');
  p.textContent = 'ACR Helper opens inside a Google Meet call.';
  const a = document.createElement('a');
  a.href = support;
  a.textContent = 'How to open it';
  const wrap = document.createElement('div');
  wrap.className = 'outside';
  wrap.append(p, a);
  box.replaceChildren(wrap);
  document.body.className = 'outside-page';
  return true;
};
