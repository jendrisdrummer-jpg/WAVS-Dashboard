// Installing an update on this computer: shared by the Home banner and Settings → This computer.
import { api, store, confirmBox, toast } from './common.js';

/**
 * Ask, install, and (as the background service) wait for the restart and reload.
 * status(text) shows progress. Returns false if the person said no or it failed.
 */
export async function installUpdate(status = () => {}, { live = false } = {}) {
  const warn = live ? ' A service is live or starting soon: updating restarts the dashboard, so screens go blank for about 30 seconds.' : '';
  if (!await confirmBox(`Update now? Screens showing the dashboard reload by themselves when it is back (about 30 seconds).${warn}`, { title: 'Update the dashboard', ok: 'Update now', danger: live })) return false;
  status('Updating… downloading the new version and installing it.');
  store.holdReload = true;
  try {
    const r = await api('POST', '/api/system/update');
    if (!r.restart) {
      store.holdReload = false;
      toast('Updated. Restart the dashboard to finish (in Terminal: Control + C, then npm start).');
      status('Updated. Restart the dashboard to finish.');
      return true;
    }
    status('Restarting… this page reloads by itself.');
    await new Promise((r2) => setTimeout(r2, 2500));
    for (let i = 0; i < 60; i++) {
      try { if ((await fetch('/api/auth/status', { cache: 'no-store' })).ok) { location.reload(); return true; } } catch { /* still restarting */ }
      await new Promise((r2) => setTimeout(r2, 1000));
    }
    status('It is taking longer than expected. Reload this page in a minute.');
  } catch (err) {
    store.holdReload = false;
    toast(err.message, true);
    status(err.message);
  }
  return false;
}
