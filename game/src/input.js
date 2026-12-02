// EMBERLINE GP — keyboard + mouse input. One job: read the player's controls.

export function createInput() {
  const input = {
    up: false, down: false, left: false, right: false,
    handbrake: false, boost: false,
    restart: false, pause: false, mute: false,
    anyKey: false,
    _keys: new Set(),
  };
  const map = {
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    Space: 'handbrake',
    ShiftLeft: 'boost', ShiftRight: 'boost',
  };
  function onDown(e) {
    if (map[e.code] !== undefined) {
      input[map[e.code]] = true;
      e.preventDefault();
    }
    if (e.code === 'KeyR') input.restart = true;
    if (e.code === 'KeyP' || e.code === 'Escape') input.pause = true;
    if (e.code === 'KeyM') input.mute = true;
    input.anyKey = true;
    input._keys.add(e.code);
  }
  function onUp(e) {
    if (map[e.code] !== undefined) input[map[e.code]] = false;
    input._keys.delete(e.code);
  }
  window.addEventListener('keydown', onDown);
  window.addEventListener('keyup', onUp);
  input.detach = () => {
    window.removeEventListener('keydown', onDown);
    window.removeEventListener('keyup', onUp);
  };
  return input;
}

// Translate raw keys into the {throttle, brake, steer, handbrake, boost, reverse}
// shape the physics step takes. Returns null while the race is not running.
export function readDriveInput(input) {
  return {
    throttle: input.up ? 1 : 0,
    brake: input.down ? 1 : 0,
    steer: (input.left ? -1 : 0) + (input.right ? 1 : 0),
    handbrake: input.handbrake,
    boost: input.boost,
    reverse: input.down,
  };
}

// One-shot flags (restart / pause / mute) are consumed by the caller so a
// held key does not retrigger every frame.
export function consumeFlag(input, name) {
  const v = input[name];
  input[name] = false;
  return v;
}
