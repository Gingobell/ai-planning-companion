import { app, BrowserWindow, dialog, globalShortcut, Menu, nativeImage, screen, shell, Tray } from "electron";
import { appUrl, isSameOrigin } from "./app-url";
import { shortcutAction } from "./window-toggle";

// Mac companion (#39, plan docs/plans/mac-companion.md): a menu bar app whose shortcut shows a small window with the
// web chat. Hiding never reloads the page, so unsent input and the conversation stay (US-06).

const SHORTCUT = "CommandOrControl+Shift+Space";
const WIDTH = 420;
const HEIGHT = 640;

let chatWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitting = false;

function createWindow(home: URL): BrowserWindow {
  const win = new BrowserWindow({
    width: WIDTH,
    height: HEIGHT,
    show: false,
    resizable: true,
    fullscreenable: false,
    titleBarStyle: "hiddenInset",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Keeps the sign-in cookie across restarts, so the user signs in once.
      partition: "persist:companion",
    },
  });

  // Links to other sites open in the default browser; the window stays on the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (!isSameOrigin(url, home) && /^https?:/.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  // Server redirects do not fire will-navigate, so both are checked.
  const keepOnApp = (event: Electron.Event, url: string) => {
    if (isSameOrigin(url, home)) return;
    event.preventDefault();
    if (/^https?:/.test(url)) void shell.openExternal(url);
  };
  win.webContents.on("will-navigate", keepOnApp);
  win.webContents.on("will-redirect", keepOnApp);

  win.webContents.on("before-input-event", (event, input) => {
    if (input.type === "keyDown" && input.key === "Escape") {
      event.preventDefault();
      win.hide();
    }
  });
  win.on("blur", () => win.hide());
  win.on("close", (event) => {
    if (quitting) return;
    event.preventDefault();
    win.hide();
  });

  void win.loadURL(home.toString());
  return win;
}

function showWindow(win: BrowserWindow): void {
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const { x, y, width, height } = display.workArea;
  win.setPosition(Math.round(x + (width - WIDTH) / 2), Math.round(y + (height - HEIGHT) / 3));
  win.show();
  win.focus();
}

function toggle(): void {
  if (!chatWindow) return;
  const action = shortcutAction({ visible: chatWindow.isVisible(), focused: chatWindow.isFocused() });
  if (action === "show") showWindow(chatWindow);
  else chatWindow.hide();
}

function createTray(): Tray {
  // macOS menu bar icons are 16 points high; the system image comes larger.
  const icon = nativeImage.createFromNamedImage("NSTouchBarComposeTemplate").resize({ height: 16 });
  icon.setTemplateImage(true);
  const item = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon);
  if (icon.isEmpty()) item.setTitle("APC");
  item.setToolTip("AI Planning Companion");
  item.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Open Chat", accelerator: SHORTCUT, click: () => chatWindow && showWindow(chatWindow) },
      { type: "separator" },
      { label: "Quit", accelerator: "Command+Q", click: () => app.quit() },
    ]),
  );
  return item;
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => chatWindow && showWindow(chatWindow));

  app.whenReady().then(() => {
    const url = appUrl(process.env.APC_URL);
    if (url.kind === "invalid") {
      dialog.showErrorBox("AI Planning Companion", url.reason);
      app.quit();
      return;
    }

    app.dock?.hide();
    chatWindow = createWindow(url.url);
    tray = createTray();

    if (!globalShortcut.register(SHORTCUT, toggle)) {
      dialog.showErrorBox(
        "AI Planning Companion",
        "Cmd+Shift+Space is used by another app. Open the chat from the menu bar icon instead.",
      );
    }
    showWindow(chatWindow);
  });

  app.on("before-quit", () => {
    quitting = true;
  });
  app.on("will-quit", () => globalShortcut.unregisterAll());
  // A menu bar app keeps running with no window open.
  app.on("window-all-closed", () => undefined);
}

// Exported only so the tray stays referenced; Electron removes a tray icon that is garbage collected.
export { tray };
