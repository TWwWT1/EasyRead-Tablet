const fs = require('node:fs');
const path = require('node:path');

function configure(app, ipcMain, trustedWindow) {
  const file = path.join(app.getPath('userData'), 'rendering.json');
  let enabled = true;
  try { enabled = JSON.parse(fs.readFileSync(file, 'utf8')).hardwareAcceleration !== false; } catch {}
  if (!enabled) app.disableHardwareAcceleration();
  ipcMain.handle('easyread:hardware', async (event, next) => {
    trustedWindow(event);
    if (typeof next === 'boolean' && next !== enabled) {
      await fs.promises.mkdir(path.dirname(file), { recursive: true });
      const temporary = file + '.' + require('node:crypto').randomUUID();
      await fs.promises.writeFile(temporary, JSON.stringify({hardwareAcceleration: next}));
      await fs.promises.rename(temporary, file);
      enabled = next;
    }
    return enabled;
  });
}
module.exports = { configure };
