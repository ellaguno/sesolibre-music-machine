// Versión de escritorio (Electron): el mismo visor, servido desde la app con el protocolo
// smm://, más la API local de la versión de desarrollo (exportar para Blender directo a disco,
// abrir carpetas y generar el .blend). Los archivos del usuario quedan en
// Documentos/SesoLibre Music Machine/ (export/, rigs/, renders/ y maquinas/ para los modelos
// de artista, que reemplazan a las máquinas procedurales igual que public/maquinas/).
import { app, BrowserWindow, protocol, net, shell, Menu } from 'electron';
import { join, resolve, normalize, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mkdirSync, statSync, readdirSync, copyFileSync } from 'node:fs';
import { createApi } from '../server/api.js';

protocol.registerSchemesAsPrivileged([{
  scheme: 'smm',
  privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true },
}]);
// La música empieza sin esperar un clic (al encadenar obras, por ejemplo)
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const appDir = resolve(import.meta.dirname, '..');
const webDir = join(appDir, 'dist-escritorio');
const resDir = app.isPackaged ? process.resourcesPath : appDir;

if (!app.requestSingleInstanceLock()) app.quit();
let win = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 900, minHeight: 600,
    backgroundColor: '#14161c',
    title: 'SesoLibre · Music Machine',
    icon: join(appDir, 'escritorio', 'icono.png'),
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false },
  });
  win.loadURL('smm://app/');
  // Los enlaces (licencias, créditos, obras) se abren en el navegador
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('smm://')) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); }
  });
  // F11 pantalla completa, Ctrl+Mayús+I herramientas de desarrollo, Ctrl+R recargar
  win.webContents.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return;
    if (i.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    else if (i.key === 'Escape' && win.isFullScreen()) win.setFullScreen(false);
    else if ((i.control || i.meta) && i.shift && i.key.toLowerCase() === 'i') { win.webContents.toggleDevTools(); e.preventDefault(); }
    else if ((i.control || i.meta) && !i.shift && i.key.toLowerCase() === 'r') { win.webContents.reload(); e.preventDefault(); }
  });
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

app.whenReady().then(() => {
  const dataDir = process.env.SMM_DATOS || join(app.getPath('documents'), 'SesoLibre Music Machine');
  for (const d of ['export', 'rigs', 'renders', 'maquinas']) mkdirSync(join(dataDir, d), { recursive: true });
  // Los guiones de Blender se copian a la carpeta de datos: dentro de la app (AppImage, .app)
  // no tienen una ruta estable para usarlos a mano después.
  const blenderDir = join(dataDir, 'blender');
  mkdirSync(blenderDir, { recursive: true });
  for (const f of readdirSync(join(resDir, 'blender')).filter((f) => f.endsWith('.py'))) copyFileSync(join(resDir, 'blender', f), join(blenderDir, f));
  const api = createApi({ dataDir, blenderScript: join(blenderDir, 'render.py') });
  const inside = (f, root) => f === root || f.startsWith(root + sep);

  protocol.handle('smm', async (req) => {
    const u = new URL(req.url);
    let path = decodeURIComponent(u.pathname);
    if (path.startsWith('/api/')) {
      const body = req.method === 'POST' ? Buffer.from(await req.arrayBuffer()) : null;
      const r = api(req.method, path + u.search, body);
      return r ? new Response(r.body, { status: r.status, headers: { 'content-type': r.type } }) : new Response('', { status: 404 });
    }
    if (path === '/' || path === '') path = '/index.html';
    // Modelos de artista del usuario primero; luego los archivos de la app
    const cands = path.startsWith('/maquinas/') ? [[join(dataDir, path), dataDir]] : [];
    cands.push([join(webDir, path), webDir]);
    for (const [f, root] of cands) {
      const n = normalize(f);
      if (!inside(n, root)) continue;
      try { if (!statSync(n).isFile()) continue; } catch { continue; }
      return net.fetch(pathToFileURL(n).toString(), { headers: req.headers });
    }
    return new Response('no encontrado', { status: 404 });
  });

  if (process.platform !== 'darwin') Menu.setApplicationMenu(null);
  createWindow();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
