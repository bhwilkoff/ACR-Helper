// Google's window comes back here with a one-time code, which goes to the panel
// that opened it (same origin only). The code is useless without the panel's
// own verifier. The window then closes.
(function () {
  const q = new URLSearchParams(location.search);
  history.replaceState(null, '', location.pathname);
  const main = document.getElementById('main');
  const say = t => main.replaceChildren(Object.assign(document.createElement('p'), { textContent: t }));
  if (!window.opener || !q.get('state')) {
    return ACR_OUTSIDE(false, '../../../support/', main) || say('Open ACR Helper inside a Google Meet call to sign in.');
  }
  window.opener.postMessage({ acrCode: q.get('code'), acrError: q.get('error'), state: q.get('state') }, location.origin);
  window.close();
})();
