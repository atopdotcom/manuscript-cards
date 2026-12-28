
(() => {
  let deferredPrompt = null;
  let installed = false;
  const button = document.getElementById('installButton');
  const dialog = document.getElementById('installDialog');
  const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const isAppleMobile = () => /iPad|iPhone|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const update = () => { button.textContent = standalone() || installed ? 'App Installed' : 'Install App'; };
  const showHelp = () => {
    const isInstalled = standalone() || installed;
    document.getElementById('installAlready').hidden = !isInstalled;
    document.getElementById('installApple').hidden = isInstalled || !isAppleMobile();
    document.getElementById('installDesktop').hidden = isInstalled || isAppleMobile();
    if (!dialog.open) dialog.showModal();
  };
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredPrompt = event;
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    deferredPrompt = null;
    update();
    if (dialog.open) dialog.close();
  });
  button.addEventListener('click', async () => {
    if (standalone() || installed || !deferredPrompt) { showHelp(); return; }
    const prompt = deferredPrompt;
    deferredPrompt = null;
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      if (choice.outcome === 'accepted') { installed = true; update(); }
    } catch { showHelp(); }
  });
  document.getElementById('copyInstallAddress').addEventListener('click', async () => {
    const address = document.getElementById('installAddress');
    const status = document.getElementById('copyInstallStatus');
    try { await navigator.clipboard.writeText(address.value); status.textContent = 'Copied'; }
    catch { address.focus(); address.select(); status.textContent = 'Selected. Press Ctrl+C to copy.'; }
  });
  update();
})();
