import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';

const LEVEL_FILE_REGEX = /^Level_(\d+)\.json$/i;
const USER_SETTINGS_FILE = path.join(os.homedir(), '.buspop-tool.settings.json');

const LEVEL_CONFIG_DIR = '_XGFrame/Game/ScriptableObjects/Gameplay/LevelConfig';
const BUS_DIFFICULTY_CONFIG = '_JellyJamBusEscape/Data/Difficulty/BusDifficultyConfig.asset';

/** The Unity Assets folder that contains `dir`, or null when `dir` is not inside the game project. */
function findAssetsRoot(dir: string): string | null {
  for (let cur = path.resolve(dir); path.dirname(cur) !== cur; cur = path.dirname(cur)) {
    if (path.basename(cur) === 'Assets' && fs.existsSync(path.join(cur, LEVEL_CONFIG_DIR))) return cur;
  }
  return null;
}

/**
 * Local-only dev/preview middleware exposing real machine filesystem paths for BusPop Level Studio.
 * Restricts read/write strictly to Level_{id}.json and blocks non-localhost origins/hosts.
 */
function attachLocalFsMiddleware(middlewares: {
  use: (fn: (req: any, res: any, next: () => void) => void) => void;
}) {
  middlewares.use((req, res, next) => {
    if (!['/api/fs/', '/api/settings', '/api/game/'].some((prefix) => req.url?.startsWith(prefix))) {
      return next();
    }

    const urlObj = new URL(req.url, 'http://localhost');
    const route = urlObj.pathname;

    const sendJson = (status: number, body: unknown) => {
      res.statusCode = status;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(body));
    };

    const host = String(req.headers.host ?? '');
    if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host)) {
      return sendJson(403, { ok: false, error: 'Host not allowed' });
    }
    const origin = req.headers.origin;
    if (origin && !/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(origin)) {
      return sendJson(403, { ok: false, error: 'Cross-origin request blocked' });
    }
    if (req.method === 'POST') {
      const ct = String(req.headers['content-type'] ?? '');
      if (!ct.toLowerCase().includes('application/json')) {
        return sendJson(415, { ok: false, error: 'Content-Type must be application/json' });
      }
    }

    if (route === '/api/settings' && req.method === 'GET') {
      try {
        if (!fs.existsSync(USER_SETTINGS_FILE)) {
          return sendJson(200, { ok: true, path: USER_SETTINGS_FILE, settings: null });
        }
        const raw = fs.readFileSync(USER_SETTINGS_FILE, 'utf-8');
        return sendJson(200, { ok: true, path: USER_SETTINGS_FILE, settings: JSON.parse(raw) });
      } catch (err) {
        console.error('[BusPop][Server] GET /api/settings failed:', err);
        return sendJson(500, { ok: false, path: USER_SETTINGS_FILE, error: (err as Error).message });
      }
    }

    if (route === '/api/settings' && req.method === 'POST') {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        try {
          const parsed = JSON.parse(Buffer.concat(chunks).toString('utf-8')) as unknown;
          fs.writeFileSync(USER_SETTINGS_FILE, JSON.stringify(parsed, null, 2) + '\n', 'utf-8');
          return sendJson(200, { ok: true, path: USER_SETTINGS_FILE });
        } catch (err) {
          console.error('[BusPop][Server] POST /api/settings failed:', err);
          return sendJson(500, { ok: false, path: USER_SETTINGS_FILE, error: (err as Error).message });
        }
      });
      return;
    }

    if (route === '/api/settings' && req.method === 'DELETE') {
      try {
        if (fs.existsSync(USER_SETTINGS_FILE)) fs.unlinkSync(USER_SETTINGS_FILE);
        return sendJson(200, { ok: true, path: USER_SETTINGS_FILE });
      } catch (err) {
        return sendJson(500, { ok: false, path: USER_SETTINGS_FILE, error: (err as Error).message });
      }
    }

    if (route === '/api/settings/open' && req.method === 'POST') {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        try {
          const raw = Buffer.concat(chunks).toString('utf-8');
          const parsed = (raw ? JSON.parse(raw) : {}) as { target?: 'folder' | 'file' };
          const target = parsed.target === 'file' ? 'file' : 'folder';
          if (target === 'file' && !fs.existsSync(USER_SETTINGS_FILE)) {
            fs.writeFileSync(USER_SETTINGS_FILE, '{}\n', 'utf-8');
          }
          if (process.platform === 'win32') {
            if (target === 'folder') {
              const arg = fs.existsSync(USER_SETTINGS_FILE)
                ? `/select,${USER_SETTINGS_FILE}`
                : path.dirname(USER_SETTINGS_FILE);
              execFile('explorer.exe', [arg], { windowsHide: false }, () => {});
            } else {
              execFile('cmd.exe', ['/c', 'start', '', USER_SETTINGS_FILE], { windowsHide: true }, () => {});
            }
          } else if (process.platform === 'darwin') {
            execFile('open', target === 'folder' ? ['-R', USER_SETTINGS_FILE] : [USER_SETTINGS_FILE], () => {});
          } else {
            execFile('xdg-open', [target === 'folder' ? path.dirname(USER_SETTINGS_FILE) : USER_SETTINGS_FILE], () => {});
          }
          return sendJson(200, { ok: true, path: USER_SETTINGS_FILE, target });
        } catch (err) {
          return sendJson(500, { ok: false, path: USER_SETTINGS_FILE, error: (err as Error).message });
        }
      });
      return;
    }

    if (route === '/api/fs/exists' && req.method === 'GET') {
      const dir = urlObj.searchParams.get('dir')?.trim() ?? '';
      if (!dir || !path.isAbsolute(dir)) return sendJson(200, { ok: true, exists: false });
      try {
        const resolved = path.resolve(dir);
        const exists = fs.existsSync(resolved) && fs.statSync(resolved).isDirectory();
        return sendJson(200, { ok: true, exists, dir: resolved });
      } catch {
        return sendJson(200, { ok: true, exists: false });
      }
    }

    if (route === '/api/fs/list' && req.method === 'GET') {
      const dir = urlObj.searchParams.get('dir')?.trim() ?? '';
      if (!dir) return sendJson(400, { ok: false, error: 'Missing dir parameter' });
      if (!path.isAbsolute(dir)) {
        return sendJson(400, { ok: false, error: `Full absolute path required: ${dir}` });
      }
      try {
        const resolved = path.resolve(dir);
        if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
          return sendJson(404, { ok: false, error: `Directory not found: ${resolved}` });
        }
        const names = fs.readdirSync(resolved);
        const files: Array<{ levelId: number; filename: string; format: 'json'; fullPath: string }> = [];
        for (const name of names) {
          const match = LEVEL_FILE_REGEX.exec(name);
          if (!match) continue;
          files.push({
            levelId: Number(match[1]),
            filename: name,
            format: 'json',
            fullPath: path.join(resolved, name),
          });
        }
        files.sort((a, b) => a.levelId - b.levelId);
        return sendJson(200, { ok: true, dir: resolved, files });
      } catch (err) {
        return sendJson(500, { ok: false, error: (err as Error).message });
      }
    }

    if (route === '/api/fs/read' && req.method === 'GET') {
      const filePath = urlObj.searchParams.get('file')?.trim() ?? '';
      if (!filePath) return sendJson(400, { ok: false, error: 'Missing file parameter' });
      if (!path.isAbsolute(filePath)) {
        return sendJson(400, { ok: false, error: `Full absolute file path required: ${filePath}` });
      }
      try {
        const resolved = path.resolve(filePath);
        if (!LEVEL_FILE_REGEX.test(path.basename(resolved))) {
          return sendJson(403, { ok: false, error: `Only Level_{id}.json can be read: ${resolved}` });
        }
        if (!fs.existsSync(resolved)) {
          return sendJson(404, { ok: false, error: `File not found: ${resolved}` });
        }
        const buf = fs.readFileSync(resolved);
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/octet-stream');
        res.end(buf);
        return;
      } catch (err) {
        return sendJson(500, { ok: false, error: (err as Error).message });
      }
    }

    if (route === '/api/fs/write' && req.method === 'POST') {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        try {
          const payload = JSON.parse(Buffer.concat(chunks).toString('utf-8')) as {
            dir: string;
            filename: string;
            encoding: 'utf8' | 'base64';
            content: string;
          };
          if (!payload.dir || !payload.filename) {
            return sendJson(400, { ok: false, error: 'Missing dir or filename' });
          }
          if (!path.isAbsolute(payload.dir.trim())) {
            return sendJson(400, { ok: false, error: `Full absolute directory path required: ${payload.dir}` });
          }
          const safeName = path.basename(payload.filename);
          if (!LEVEL_FILE_REGEX.test(safeName)) {
            return sendJson(403, { ok: false, error: `Only Level_{id}.json can be written: ${safeName}` });
          }
          const resolvedDir = path.resolve(payload.dir.trim());
          fs.mkdirSync(resolvedDir, { recursive: true });
          const fullPath = path.join(resolvedDir, safeName);
          if (payload.encoding === 'base64') {
            fs.writeFileSync(fullPath, Buffer.from(payload.content, 'base64'));
          } else {
            fs.writeFileSync(fullPath, payload.content, 'utf-8');
          }
          return sendJson(200, { ok: true, fullPath });
        } catch (err) {
          return sendJson(500, { ok: false, error: (err as Error).message });
        }
      });
      return;
    }

    // Read-only: LevelConfig*.asset of the game project the level folder belongs to
    if (route === '/api/game/level-config' && req.method === 'GET') {
      const dir = urlObj.searchParams.get('dir')?.trim() ?? '';
      try {
        const root = dir && path.isAbsolute(dir) ? findAssetsRoot(dir) : null;
        if (!root) return sendJson(200, { ok: true, configs: [], difficulty: null });
        const configDir = path.join(root, LEVEL_CONFIG_DIR);
        const configs = fs
          .readdirSync(configDir)
          .filter((name) => /^LevelConfig.*\.asset$/i.test(name))
          .map((name) => ({ name: name.replace(/\.asset$/i, ''), text: fs.readFileSync(path.join(configDir, name), 'utf-8') }));
        const difficultyFile = path.join(root, BUS_DIFFICULTY_CONFIG);
        const difficulty = fs.existsSync(difficultyFile) ? fs.readFileSync(difficultyFile, 'utf-8') : null;
        return sendJson(200, { ok: true, configs, difficulty });
      } catch (err) {
        return sendJson(500, { ok: false, error: (err as Error).message });
      }
    }

    if (route === '/api/fs/open-folder' && req.method === 'POST') {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        try {
          const payload = JSON.parse(Buffer.concat(chunks).toString('utf-8')) as { dir?: string };
          const rawDir = payload.dir?.trim() ?? '';
          if (!rawDir || !path.isAbsolute(rawDir)) {
            return sendJson(400, { ok: false, error: 'Full absolute directory path required' });
          }
          const resolvedDir = path.resolve(rawDir);
          if (!fs.existsSync(resolvedDir) || !fs.statSync(resolvedDir).isDirectory()) {
            return sendJson(404, { ok: false, error: `Folder not found: ${resolvedDir}` });
          }
          if (process.platform === 'win32') {
            execFile('explorer.exe', [resolvedDir], { windowsHide: false }, () => {});
          } else if (process.platform === 'darwin') {
            execFile('open', [resolvedDir], () => {});
          } else {
            execFile('xdg-open', [resolvedDir], () => {});
          }
          return sendJson(200, { ok: true, dir: resolvedDir });
        } catch (err) {
          return sendJson(500, { ok: false, error: (err as Error).message });
        }
      });
      return;
    }

    if (route === '/api/fs/pick-folder' && req.method === 'GET') {
      const rawInitial = (urlObj.searchParams.get('initial') ?? '').trim();
      let safeInitial = '';
      if (rawInitial && path.isAbsolute(rawInitial)) {
        try {
          const candidate = path.resolve(rawInitial);
          if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
            safeInitial = candidate;
          }
        } catch {
          safeInitial = '';
        }
      }

      if (process.platform === 'win32') {
        const psExe = fs.existsSync(
          path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
        )
          ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
          : 'powershell.exe';

        const psScript = [
          '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
          '$OutputEncoding = [System.Text.Encoding]::UTF8',
          '$initDir = $env:BP_PICK_INITIAL',
          'try {',
          '  Add-Type -Language CSharp -TypeDefinition @"',
          'using System;',
          'using System.Runtime.InteropServices;',
          'public static class BpPicker {',
          '  [ComImport, Guid("DC1C5A9C-E88A-4dde-A5A1-60F82A20AEF7")] class FileOpenDlg {}',
          '  [ComImport, Guid("42f85136-db7e-439c-85f1-e4075d135fc8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]',
          '  interface IFileDialog {',
          '    [PreserveSig] int Show(IntPtr parent);',
          '    void SetFileTypes(uint c, IntPtr rg);',
          '    void SetFileTypeIndex(uint i);',
          '    void GetFileTypeIndex(out uint i);',
          '    void Advise(IntPtr p, out uint c);',
          '    void Unadvise(uint c);',
          '    void SetOptions(uint fos);',
          '    void GetOptions(out uint fos);',
          '    void SetDefaultFolder(IShellItem psi);',
          '    void SetFolder(IShellItem psi);',
          '    void GetFolder(out IShellItem ppsi);',
          '    void GetCurrentSelection(out IShellItem ppsi);',
          '    void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string psz);',
          '    void GetFileName([MarshalAs(UnmanagedType.LPWStr)] out string psz);',
          '    void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string psz);',
          '    void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string psz);',
          '    void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string psz);',
          '    void GetResult(out IShellItem ppsi);',
          '  }',
          '  [ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]',
          '  interface IShellItem {',
          '    void BindToHandler(IntPtr pbc, ref Guid bhid, ref Guid riid, out IntPtr ppv);',
          '    void GetParent(out IShellItem ppsi);',
          '    void GetDisplayName(uint sigdnName, [MarshalAs(UnmanagedType.LPWStr)] out string ppszName);',
          '  }',
          '  [DllImport("shell32.dll", CharSet = CharSet.Unicode)]',
          '  static extern int SHCreateItemFromParsingName(string path, IntPtr pbc, ref Guid riid, out IShellItem ppv);',
          '  public static string Pick(string initialDir, IntPtr ownerHwnd) {',
          '    var dlg = (IFileDialog)new FileOpenDlg();',
          '    try {',
          '      uint opts; dlg.GetOptions(out opts);',
          '      dlg.SetOptions(opts | 0x20u | 0x40u);',
          '      dlg.SetTitle("Select BusPop Level Folder");',
          '      if (!string.IsNullOrEmpty(initialDir)) {',
          '        var iid = typeof(IShellItem).GUID;',
          '        IShellItem item;',
          '        if (SHCreateItemFromParsingName(initialDir, IntPtr.Zero, ref iid, out item) == 0 && item != null) {',
          '          dlg.SetFolder(item);',
          '          Marshal.FinalReleaseComObject(item);',
          '        }',
          '      }',
          '      if (dlg.Show(ownerHwnd) == 0) {',
          '        IShellItem res; dlg.GetResult(out res);',
          '        try {',
          '          string path; res.GetDisplayName(0x80058000u, out path);',
          '          return path;',
          '        } finally { if (res != null) Marshal.FinalReleaseComObject(res); }',
          '      }',
          '      return "";',
          '    } finally { Marshal.FinalReleaseComObject(dlg); }',
          '  }',
          '}',
          '"@',
          '  Add-Type -AssemblyName System.Windows.Forms',
          '  $owner = New-Object System.Windows.Forms.Form',
          '  $owner.TopMost = $true',
          '  $owner.ShowInTaskbar = $false',
          '  $owner.Opacity = 0',
          '  $owner.StartPosition = [System.Windows.Forms.FormStartPosition]::Manual',
          '  $owner.Location = New-Object System.Drawing.Point(-32000, -32000)',
          '  try {',
          '    $hwnd = $owner.Handle',
          '    $picked = [BpPicker]::Pick($initDir, $hwnd)',
          '    if ($picked) { Write-Output $picked }',
          '  } finally { $owner.Dispose() }',
          '} catch {',
          '  Add-Type -AssemblyName System.Windows.Forms',
          '  [System.Windows.Forms.Application]::EnableVisualStyles()',
          '  $owner = New-Object System.Windows.Forms.Form',
          '  $owner.TopMost = $true',
          '  $owner.ShowInTaskbar = $false',
          '  $owner.Opacity = 0',
          '  $owner.StartPosition = [System.Windows.Forms.FormStartPosition]::Manual',
          '  $owner.Location = New-Object System.Drawing.Point(-32000, -32000)',
          '  $fb = New-Object System.Windows.Forms.FolderBrowserDialog',
          '  $fb.Description = "Select BusPop Level Folder"',
          '  if ($initDir -and (Test-Path -LiteralPath $initDir -PathType Container)) { $fb.SelectedPath = $initDir }',
          '  try {',
          '    if ($fb.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $fb.SelectedPath }',
          '  } finally { $fb.Dispose(); $owner.Dispose() }',
          '}',
        ].join('\n');

        execFile(
          psExe,
          ['-NoProfile', '-NonInteractive', '-STA', '-Command', psScript],
          {
            timeout: 120000,
            windowsHide: true,
            encoding: 'utf8',
            env: { ...process.env, BP_PICK_INITIAL: safeInitial },
          },
          (err, stdout) => {
            if (err) return sendJson(500, { ok: false, error: err.message });
            const picked = stdout.replace(/^\uFEFF/, '').trim();
            return sendJson(200, { ok: true, path: picked ? path.normalize(picked) : null });
          },
        );
        return;
      }

      return sendJson(501, { ok: false, error: `Unsupported platform: ${process.platform}` });
    }

    return next();
  });
}

function localFsPlugin(): Plugin {
  return {
    name: 'buspop-local-fs',
    configureServer(server) {
      attachLocalFsMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachLocalFsMiddleware(server.middlewares);
    },
  };
}

export default defineConfig({
  base: './', // GitHub Pages serves the build from /<repo>/
  plugins: [react(), tailwindcss(), localFsPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  worker: { format: 'es' },
  server: {
    port: 5174,
    open: false,
  },
});
