import { app, BrowserWindow, Menu, type MenuItemConstructorOptions } from "electron"

import { CHANNELS, type Command } from "../shared/contract.ts"

const send = (command: Command) => () => {
  BrowserWindow.getFocusedWindow()?.webContents.send(CHANNELS.command, command)
}

/**
 * The application menu: the platform's standard menus (Edit and Window keep copy, paste and the
 * window controls working) and a Tide menu whose items ask the renderer to act. Keep a shortcut
 * here only when the interface shows it too.
 */
export const installMenu = () => {
  const mac = process.platform === "darwin"
  const template: Array<MenuItemConstructorOptions> = [
    ...(mac ? [{ role: "appMenu" } satisfies MenuItemConstructorOptions] : []),
    { role: "fileMenu" },
    { role: "editMenu" },
    {
      label: "Tide",
      submenu: [
        { label: "New task", accelerator: "CmdOrCtrl+N", click: send("new-task") },
        { type: "separator" },
        {
          label: "Start or pause focus",
          accelerator: "CmdOrCtrl+Return",
          click: send("toggle-timer"),
        },
        { label: "Stop focus", accelerator: "CmdOrCtrl+.", click: send("stop-timer") },
        { type: "separator" },
        { label: "Weekly review", accelerator: "CmdOrCtrl+Shift+W", click: send("toggle-review") },
      ],
    },
    { role: "viewMenu" },
    { role: "windowMenu" },
    {
      role: "help",
      submenu: [
        { label: "Keyboard shortcuts", accelerator: "CmdOrCtrl+/", click: send("show-shortcuts") },
        { label: `About ${app.name}`, role: "about", visible: !mac },
      ],
    },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}
