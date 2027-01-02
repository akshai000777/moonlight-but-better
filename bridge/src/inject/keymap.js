"use strict";

/**
 * Maps a browser KeyboardEvent.code to a Windows virtual-key code and an
 * X11 keysym name. The browser always reports physical layout ("KeyA" is the
 * key left of "KeyS" on a QWERTY board, whatever the layout), which is exactly
 * what a remote desktop wants.
 */
const TABLE = new Map();

function add(code, vk, x) {
  TABLE.set(code, { vk, x });
}

for (let i = 0; i < 26; i += 1) {
  const letter = String.fromCharCode(65 + i);
  add(`Key${letter}`, 0x41 + i, letter.toLowerCase());
}
for (let i = 0; i <= 9; i += 1) {
  add(`Digit${i}`, 0x30 + i, String(i));
  add(`Numpad${i}`, 0x60 + i, `KP_${i}`);
}
for (let i = 1; i <= 12; i += 1) {
  add(`F${i}`, 0x6f + i, `F${i}`);
}

Object.entries({
  Escape: [0x1b, "Escape"],
  Tab: [0x09, "Tab"],
  CapsLock: [0x14, "Caps_Lock"],
  Space: [0x20, "space"],
  Enter: [0x0d, "Return"],
  NumpadEnter: [0x0d, "KP_Enter"],
  Backspace: [0x08, "BackSpace"],
  Delete: [0x2e, "Delete"],
  Insert: [0x2d, "Insert"],
  Home: [0x24, "Home"],
  End: [0x23, "End"],
  PageUp: [0x21, "Prior"],
  PageDown: [0x22, "Next"],
  ArrowLeft: [0x25, "Left"],
  ArrowUp: [0x26, "Up"],
  ArrowRight: [0x27, "Right"],
  ArrowDown: [0x28, "Down"],
  ShiftLeft: [0xa0, "Shift_L"],
  ShiftRight: [0xa1, "Shift_R"],
  ControlLeft: [0xa2, "Control_L"],
  ControlRight: [0xa3, "Control_R"],
  AltLeft: [0xa4, "Alt_L"],
  AltRight: [0xa5, "Alt_R"],
  MetaLeft: [0x5b, "Super_L"],
  MetaRight: [0x5c, "Super_R"],
  Minus: [0xbd, "minus"],
  Equal: [0xbb, "equal"],
  BracketLeft: [0xdb, "bracketleft"],
  BracketRight: [0xdd, "bracketright"],
  Backslash: [0xdc, "backslash"],
  Semicolon: [0xba, "semicolon"],
  Quote: [0xde, "apostrophe"],
  Comma: [0xbc, "comma"],
  Period: [0xbe, "period"],
  Slash: [0xbf, "slash"],
  Backquote: [0xc0, "grave"],
  NumpadMultiply: [0x6a, "KP_Multiply"],
  NumpadDivide: [0x6f, "KP_Divide"],
  NumpadAdd: [0x6b, "KP_Add"],
  NumpadSubtract: [0x6d, "KP_Subtract"],
  NumpadDecimal: [0x6e, "KP_Decimal"],
  PrintScreen: [0x2c, "Print"],
  ScrollLock: [0x91, "Scroll_Lock"],
  Pause: [0x13, "Pause"],
  ContextMenu: [0x5d, "Menu"],
  IntlBackslash: [0xe2, "less"],
}).forEach(([code, [vk, x]]) => add(code, vk, x));

function lookup(code) {
  return TABLE.get(code) || null;
}

module.exports = { lookup, TABLE };
