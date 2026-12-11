'use strict';

const release = 'https://github.com/Init-Blank-Studio/forkline/releases/latest';

function newer(tag, current) {
  if (!/^v\d+\.\d+\.\d+$/.test(tag)) return false;
  const parts = current.split('.').map(Number);
  for (const [i, n] of tag.slice(1).split('.').map(Number).entries()) {
    if (n !== parts[i]) return n > parts[i];
  }
  return false;
}

async function check(win, zh, remember, electron = require('electron'), getUpdater = () => require('electron-updater').autoUpdater, platform = process.platform) {
  const { app, dialog, shell, net } = electron;
  if (platform === 'darwin') {
    // Unsigned DMGs require a manual install. Never open a URL supplied by the feed.
    const res = await net.fetch('https://api.github.com/repos/Init-Blank-Studio/forkline/releases/latest');
    if (!res.ok) return;
    const tag = (await res.json()).tag_name;
    if (!newer(tag, app.getVersion()) || win.isDestroyed()) return;
    const { response } = await dialog.showMessageBox(win, {
      message: zh ? '发现新版 Forkline ' + tag : 'Forkline ' + tag + ' is available',
      buttons: zh ? ['前往下载', '稍后'] : ['Open downloads', 'Later'], cancelId: 1
    });
    if (response === 0) await shell.openExternal(release);
    return;
  }
  if (platform !== 'win32' && !(platform === 'linux' && process.env.APPIMAGE)) return;
  const updater = getUpdater();
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.disableWebInstaller = true;
  updater.disableDifferentialDownload = true;
  updater.allowPrerelease = false;
  updater.allowDowngrade = false;
  updater.on('error', e => console.warn('Update unavailable:', e.message));
  updater.once('update-downloaded', ({ version }) => {
    if (win.isDestroyed()) return;
    dialog.showMessageBox(win, {
      message: zh ? 'Forkline ' + version + ' 已下载' : 'Forkline ' + version + ' is ready',
      detail: zh ? '可以立即重启，也可以继续工作，退出时自动安装。' : 'Restart now or keep working and install on exit.',
      buttons: zh ? ['退出时安装', '立即重启'] : ['Install on exit', 'Restart now'],
      defaultId: 0, cancelId: 0
    }).then(({ response }) => {
      if (response !== 1 || win.isDestroyed()) return;
      remember(version);
      updater.quitAndInstall(true, true);
    }).catch(e => console.warn(e.message));
  });
  const result = await updater.checkForUpdates();
  if (result?.downloadPromise) await result.downloadPromise;
}

module.exports = { check, newer };
