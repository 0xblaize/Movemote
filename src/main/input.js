// Real system cursor control.
//
// We use the OS input-injection path (nut-js -> libnut -> CGEvent on macOS,
// SendInput on Windows). This moves the one real cursor. It does NOT register
// a second virtual pointer, so the host's physical mouse and the remote share
// the same cursor and stay in sync by definition.
//
// Set MOVEMOTE_MOCK=1 to run the protocol without touching a real cursor
// (useful on headless/CI machines with no display).

const MOCK = process.env.MOVEMOTE_MOCK === '1';

let nut = null;
let Point = null;
let Button = null;
let Key = null;

if (!MOCK) {
  const n = require('@nut-tree-fork/nut-js');
  nut = n;
  Point = n.Point;
  Button = n.Button;
  Key = n.Key;
  // Lowest latency: no artificial delays between actions.
  nut.mouse.config.autoDelayMs = 0;
  nut.keyboard.config.autoDelayMs = 0;
}

// Browser KeyboardEvent.code -> nut-js Key name. Covers the common keyboard;
// printable characters are sent as text (see typeText) so layout/shift is
// handled by the browser, and this map is for non-printable + shortcut keys.
const CODE_TO_KEY = {
  Escape: 'Escape', Enter: 'Enter', Tab: 'Tab', Space: 'Space', Backspace: 'Backspace', Delete: 'Delete',
  ArrowLeft: 'Left', ArrowRight: 'Right', ArrowUp: 'Up', ArrowDown: 'Down',
  Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', Insert: 'Insert',
  CapsLock: 'CapsLock', PrintScreen: 'Print',
  ShiftLeft: 'LeftShift', ShiftRight: 'RightShift',
  ControlLeft: 'LeftControl', ControlRight: 'RightControl',
  AltLeft: 'LeftAlt', AltRight: 'RightAlt',
  MetaLeft: 'LeftSuper', MetaRight: 'RightSuper',
  Minus: 'Minus', Equal: 'Equal', BracketLeft: 'LeftBracket', BracketRight: 'RightBracket',
  Backslash: 'Backslash', Semicolon: 'Semicolon', Quote: 'Quote', Backquote: 'Grave',
  Comma: 'Comma', Period: 'Period', Slash: 'Slash',
};
for (let i = 0; i < 26; i++) CODE_TO_KEY['Key' + String.fromCharCode(65 + i)] = String.fromCharCode(65 + i);
for (let i = 0; i <= 9; i++) CODE_TO_KEY['Digit' + i] = 'Num' + i;
for (let i = 1; i <= 12; i++) CODE_TO_KEY['F' + i] = 'F' + i;

function nutKey(code) {
  const name = CODE_TO_KEY[code];
  return name && Key && Key[name] !== undefined ? Key[name] : null;
}

function modKeys(mods) {
  const out = [];
  if (!Key) return out;
  if (mods.ctrl) out.push(Key.LeftControl);
  if (mods.alt) out.push(Key.LeftAlt);
  if (mods.shift) out.push(Key.LeftShift);
  if (mods.meta) out.push(Key.LeftSuper);
  return out;
}

const BUTTONS = MOCK
  ? { left: 0, middle: 1, right: 2 }
  : { left: Button.LEFT, middle: Button.MIDDLE, right: Button.RIGHT };

// Mock cursor state so the server/protocol can be exercised with no display.
let mockPos = { x: 0, y: 0 };
let bounds = { width: 1920, height: 1080 };

function setBounds(width, height) {
  bounds = { width, height };
}

function currentBounds() {
  return { width: bounds.width, height: bounds.height };
}

function clamp(x, y) {
  return {
    x: Math.max(0, Math.min(bounds.width - 1, Math.round(x))),
    y: Math.max(0, Math.min(bounds.height - 1, Math.round(y))),
  };
}

async function getPosition() {
  if (MOCK) return { ...mockPos };
  const p = await nut.mouse.getPosition();
  return { x: p.x, y: p.y };
}

async function setPosition(x, y) {
  const c = clamp(x, y);
  if (MOCK) {
    mockPos = c;
    return c;
  }
  await nut.mouse.setPosition(new Point(c.x, c.y));
  return c;
}

// Relative move (trackpad feel): read the current real position, apply the
// delta, clamp, set. Reading each time keeps us in sync with any physical
// movement the host user made between packets.
async function moveBy(dx, dy) {
  const cur = await getPosition();
  return setPosition(cur.x + dx, cur.y + dy);
}

// Absolute move from normalized 0..1 screen coordinates (screen-mirror mode).
async function moveToNormalized(nx, ny) {
  return setPosition(nx * bounds.width, ny * bounds.height);
}

async function buttonDown(name = 'left') {
  if (MOCK) return;
  await nut.mouse.pressButton(BUTTONS[name] ?? BUTTONS.left);
}

async function buttonUp(name = 'left') {
  if (MOCK) return;
  await nut.mouse.releaseButton(BUTTONS[name] ?? BUTTONS.left);
}

async function click(name = 'left', double = false) {
  if (MOCK) return;
  const b = BUTTONS[name] ?? BUTTONS.left;
  await nut.mouse.click(b);
  if (double) await nut.mouse.click(b);
}

async function scroll(dx, dy) {
  if (MOCK) return;
  if (dy) dy > 0 ? await nut.mouse.scrollDown(dy) : await nut.mouse.scrollUp(-dy);
  if (dx) dx > 0 ? await nut.mouse.scrollRight(dx) : await nut.mouse.scrollLeft(-dx);
}

// Type printable text (preserves the character the controller actually produced,
// so layout and shift are already resolved browser-side).
async function typeText(text) {
  if (MOCK || !text) return;
  await nut.keyboard.type(text);
}

// Press a non-printable / shortcut key, optionally with modifiers held
// (e.g. Ctrl+C, Alt+Tab, arrow keys, Enter).
async function pressKey(code, mods = {}) {
  if (MOCK) return;
  const k = nutKey(code);
  if (k === null) return;
  const held = modKeys(mods);
  for (const m of held) await nut.keyboard.pressKey(m);
  await nut.keyboard.pressKey(k);
  await nut.keyboard.releaseKey(k);
  for (const m of held.reverse()) await nut.keyboard.releaseKey(m);
}

module.exports = {
  MOCK,
  setBounds,
  currentBounds,
  getPosition,
  setPosition,
  moveBy,
  moveToNormalized,
  buttonDown,
  buttonUp,
  click,
  scroll,
  typeText,
  pressKey,
};
