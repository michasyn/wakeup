export interface RotationInteractionState {
  angle: number; // Cumulative clockwise interactive rotation offset in radians
  spinRate: number; // Smoothed instantaneous angular velocity in rad/s
}

/**
 * Interactive pointer & touch-glide rotation controller.
 * Combines direct angular torque around the portal center (plus horizontal glide near center),
 * silky flywheel inertia after swipes, and gentle edge-position rotation modulation on desktop.
 * Uses a single reusable output object for zero per-frame allocations and reports isSettled()
 * for idle CPU/GPU savings.
 */
export class RotationInteractionController {
  private currentAngle = 0;
  private targetAngle = 0;
  private spinVelocity = 0;
  private pointerBias = 0;
  private currentSpinRate = 0;

  private hasLastPos = false;
  private lastX = 0;
  private lastY = 0;
  private lastMoveTime = 0;

  private outState: RotationInteractionState = {
    angle: 0,
    spinRate: 0,
  };

  private clientToPortalCoords(
    clientX: number,
    clientY: number,
    rect: DOMRect
  ): { x: number; y: number; nx: number } | null {
    if (rect.width <= 0 || rect.height <= 0) return null;

    const u = (clientX - rect.left) / rect.width;
    const v = 1.0 - (clientY - rect.top) / rect.height; // WebGL Y-up
    const aspect = rect.width / Math.max(1, rect.height);
    const scaleX = aspect >= 1 ? aspect : 1;
    const scaleY = aspect >= 1 ? 1 : 1 / Math.max(aspect, 0.001);

    return {
      x: (u - 0.5) * scaleX,
      y: (v - 0.5) * scaleY,
      nx: Math.max(-1, Math.min(1, u * 2 - 1)),
    };
  }

  public beginTouch(clientX: number, clientY: number, rect: DOMRect): void {
    const pos = this.clientToPortalCoords(clientX, clientY, rect);
    if (!pos) return;
    this.lastX = pos.x;
    this.lastY = pos.y;
    this.lastMoveTime = performance.now();
    this.hasLastPos = true;
    this.pointerBias = 0;
  }

  public onPointerMove(
    clientX: number,
    clientY: number,
    rect: DOMRect,
    isTouch: boolean
  ): void {
    const pos = this.clientToPortalCoords(clientX, clientY, rect);
    if (!pos) return;

    const now = performance.now();

    // Desktop cursor position gently modulates continuous rotation speed/direction outside a calm center band
    if (!isTouch) {
      const absNx = Math.abs(pos.nx);
      const deadzone = 0.14;
      if (absNx <= deadzone) {
        this.pointerBias = 0;
      } else {
        const mag = (absNx - deadzone) / (1 - deadzone);
        this.pointerBias = Math.sign(pos.nx) * mag * mag;
      }
    } else {
      this.pointerBias = 0;
    }

    if (!this.hasLastPos) {
      this.lastX = pos.x;
      this.lastY = pos.y;
      this.lastMoveTime = now;
      this.hasLastPos = true;
      return;
    }

    const dx = pos.x - this.lastX;
    const dy = pos.y - this.lastY;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.0004) return;

    const dtSec = Math.max(0.008, Math.min(0.12, (now - this.lastMoveTime) / 1000));
    const r2 = pos.x * pos.x + pos.y * pos.y;
    const r = Math.sqrt(r2);

    // Positive torque rotates clockwise on screen (y*dx - x*dy in Y-up coordinates)
    const torque = (this.lastY * dx - this.lastX * dy) / (r2 + 0.085);

    // Smooth horizontal glide contribution near center so straight left-right swipes also turn naturally
    const centerWeight = Math.max(0, 1 - r / 0.34);
    const horizGlide = dx * 2.15 * centerWeight * centerWeight;

    const gain = isTouch ? 1.4 : 1.0;
    const rawDelta = Math.max(-0.35, Math.min(0.35, (torque * 1.18 + horizGlide) * gain));

    this.targetAngle += rawDelta;

    const instVel = Math.max(-3.0, Math.min(3.0, rawDelta / dtSec));
    this.spinVelocity = Math.max(
      -2.4,
      Math.min(2.4, this.spinVelocity * 0.62 + instVel * 0.38)
    );

    this.lastX = pos.x;
    this.lastY = pos.y;
    this.lastMoveTime = now;
  }

  public endStroke(clearBias = true): void {
    this.hasLastPos = false;
    if (clearBias) {
      this.pointerBias = 0;
    }
  }

  public isSettled(): boolean {
    return (
      Math.abs(this.targetAngle - this.currentAngle) < 0.0005 &&
      Math.abs(this.spinVelocity) < 0.001 &&
      Math.abs(this.pointerBias) < 0.001 &&
      Math.abs(this.currentSpinRate) < 0.001
    );
  }

  public step(dtSec: number): RotationInteractionState {
    const dt = Math.min(0.1, Math.max(0, dtSec));

    // Gentle continuous drift driven by desktop cursor side + decaying touch/mouse flywheel momentum
    const biasVel = this.pointerBias * 0.44;
    this.targetAngle += (this.spinVelocity + biasVel) * dt;

    // Silky flywheel coast-down over ~2.2 seconds
    this.spinVelocity *= Math.exp(-dt * 1.45);
    if (Math.abs(this.spinVelocity) < 0.0008) {
      this.spinVelocity = 0;
    }

    const prevAngle = this.currentAngle;
    const follow = 1 - Math.exp(-dt * 8.5);
    this.currentAngle += (this.targetAngle - this.currentAngle) * follow;

    if (Math.abs(this.targetAngle - this.currentAngle) < 0.0001 && this.spinVelocity === 0 && this.pointerBias === 0) {
      this.currentAngle = this.targetAngle;
    }

    const measuredRate = dt > 0.0001 ? (this.currentAngle - prevAngle) / dt : 0;
    const rateAlpha = 1 - Math.exp(-dt * 5.0);
    this.currentSpinRate += (measuredRate - this.currentSpinRate) * rateAlpha;
    if (Math.abs(this.currentSpinRate) < 0.0008 && this.spinVelocity === 0 && this.pointerBias === 0) {
      this.currentSpinRate = 0;
    }

    this.outState.angle = this.currentAngle;
    this.outState.spinRate = this.currentSpinRate;
    return this.outState;
  }

  public getCurrent(): RotationInteractionState {
    this.outState.angle = this.currentAngle;
    this.outState.spinRate = this.currentSpinRate;
    return this.outState;
  }

  public reset(): void {
    this.currentAngle = 0;
    this.targetAngle = 0;
    this.spinVelocity = 0;
    this.pointerBias = 0;
    this.currentSpinRate = 0;
    this.hasLastPos = false;
    this.outState.angle = 0;
    this.outState.spinRate = 0;
  }
}
