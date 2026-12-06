/**
 * Pure arcade vehicle physics step (unit-testable without Three.js or DOM/CSS).
 */
export function stepVehiclePhysics(state, input, dt) {
  const maxFwd = state.maxSpeed ?? 16.5;
  const maxRev = -5.5;
  let { x, z, heading, speed } = state;

  if (input.brake) {
    const decel = 18 * dt;
    if (Math.abs(speed) <= decel) speed = 0;
    else speed -= Math.sign(speed) * decel;
  } else if (input.throttle > 0) {
    speed = Math.min(maxFwd, speed + 11.5 * dt);
  } else if (input.throttle < 0) {
    if (speed > 0.4) speed = Math.max(0, speed - 16 * dt);
    else speed = Math.max(maxRev, speed - 8.5 * dt);
  } else {
    const drag = 4.2 * dt;
    if (Math.abs(speed) <= drag) speed = 0;
    else speed -= Math.sign(speed) * drag;
  }

  const speedRatio = Math.min(1, Math.abs(speed) / 4.5);
  if (Math.abs(speed) > 0.15 && input.steer !== 0) {
    const dir = speed >= 0 ? 1 : -1;
    heading += -input.steer * dir * 2.15 * speedRatio * dt;
  }

  const fx = -Math.sin(heading);
  const fz = -Math.cos(heading);
  const nextX = x + fx * speed * dt;
  const nextZ = z + fz * speed * dt;

  return { ...state, x: nextX, z: nextZ, heading, speed, fx, fz };
}
