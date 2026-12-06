// What the global shortcut does (#39 M1): bring the chat forward unless it is already the window in use.

export type WindowState = { visible: boolean; focused: boolean };

export function shortcutAction({ visible, focused }: WindowState): "show" | "hide" {
  return visible && focused ? "hide" : "show";
}
