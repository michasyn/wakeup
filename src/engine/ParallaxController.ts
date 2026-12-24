import type { TiltSensorStatus } from '../types';

export interface ParallaxVector {
  x: number; // -1 (left) to +1 (right)
  y: number; // -1 (bottom) to +1 (top, math/WebGL Y-up)
}

type DeviceOrientationWithPermission = typeof DeviceOrientationEvent & {
  requestPermission?: () => Promise<'granted' | 'denied'>;
};

function getScreenOrientationAngle(): number {
  if (typeof window === 'undefined') return 0;
  if (window.screen?.orientation && typeof window.screen.orientation.angle === 'number') {
    return window.screen.orientation.angle;
  }
  const legacy = (window as unknown as { orientation?: number }).orientation;
  return typeof legacy === 'number' ? legacy : 0;
}

function isLikelyMobileDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const hasTouch = navigator.maxTouchPoints > 0;
  return coarsePointer || hasTouch;
}

export class ParallaxController {
  private targetX = 0;
  private targetY = 0;
  private currentX = 0;
  private currentY = 0;

  private sensorStatus: TiltSensorStatus = 'unsupported';
  private sensorListening = false;
  private hasBaseline = false;
  private baseBeta = 45;
  private baseGamma = 0;

  private onStatusChange: (status: TiltSensorStatus) => void;
  private handleOrientationBound: (e: DeviceOrientationEvent) => void;
  private handleScreenRotateBound: () => void;

  constructor(onStatusChange: (status: TiltSensorStatus) => void) {
    this.onStatusChange = onStatusChange;
    this.handleOrientationBound = this.handleDeviceOrientation.bind(this);
    this.handleScreenRotateBound = () => {
      // Re-calibrate natural holding angle cleanly after rotating the phone
      this.hasBaseline = false;
    };

    this.initSensorCapability();
  }

  public getSensorStatus(): TiltSensorStatus {
    return this.sensorStatus;
  }

  private setStatus(next: TiltSensorStatus): void {
    if (this.sensorStatus === next) return;
    this.sensorStatus = next;
    this.onStatusChange(next);
  }

  private initSensorCapability(): void {
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
      this.setStatus('unsupported');
      return;
    }

    const mobile = isLikelyMobileDevice();
    if (!mobile) {
      this.setStatus('unsupported');
      return;
    }

    const DOE = window.DeviceOrientationEvent as DeviceOrientationWithPermission;
    if (typeof DOE.requestPermission === 'function') {
      // iOS 13+ requires a user gesture before accessing tilt sensors
      this.setStatus('prompt');
      return;
    }

    // Android & other mobile browsers allow immediate listening
    this.attachOrientationListener();
  }

  public async requestMobileSensorPermission(): Promise<TiltSensorStatus> {
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
      this.setStatus('unsupported');
      return this.sensorStatus;
    }

    const DOE = window.DeviceOrientationEvent as DeviceOrientationWithPermission;
    if (typeof DOE.requestPermission === 'function') {
      try {
        const result = await DOE.requestPermission();
        if (result === 'granted') {
          this.attachOrientationListener();
          this.setStatus('active');
        } else {
          this.setStatus('denied');
        }
      } catch {
        this.setStatus('denied');
      }
      return this.sensorStatus;
    }

    this.attachOrientationListener();
    return this.sensorStatus;
  }

  private attachOrientationListener(): void {
    if (this.sensorListening) return;
    this.sensorListening = true;
    this.hasBaseline = false;
    window.addEventListener('deviceorientation', this.handleOrientationBound, true);
    window.addEventListener('orientationchange', this.handleScreenRotateBound);
  }

  private handleDeviceOrientation(e: DeviceOrientationEvent): void {
    if (e.beta === null || e.gamma === null) return;

    // Confirm active sensor once real readings arrive
    if (this.sensorStatus !== 'active') {
      this.setStatus('active');
    }

    const beta = e.beta;
    const gamma = e.gamma;

    if (!this.hasBaseline) {
      this.baseBeta = beta;
      this.baseGamma = gamma;
      this.hasBaseline = true;
      return;
    }

    // Gently adapt neutral holding posture over time so slight posture changes stay centered
    this.baseBeta += (beta - this.baseBeta) * 0.004;
    this.baseGamma += (gamma - this.baseGamma) * 0.004;

    const dBeta = beta - this.baseBeta;
    const dGamma = gamma - this.baseGamma;

    // Map physical tilt axes cleanly according to screen rotation (portrait vs landscape)
    const angle = ((getScreenOrientationAngle() % 360) + 360) % 360;
    let tiltX = dGamma;
    let tiltY = -dBeta;

    if (angle === 90) {
      tiltX = dBeta;
      tiltY = dGamma;
    } else if (angle === 270) {
      tiltX = -dBeta;
      tiltY = -dGamma;
    } else if (angle === 180) {
      tiltX = -dGamma;
      tiltY = dBeta;
    }

    // Soft hyperbolic tangent saturation over ±22° for silky, boundary-free floating response
    const sensitivityDeg = 22;
    this.targetX = Math.tanh(tiltX / sensitivityDeg);
    this.targetY = Math.tanh(tiltY / sensitivityDeg);
  }

  public setPointerFromClient(clientX: number, clientY: number, rect: DOMRect): void {
    // Let active tilt sensor own parallax on mobile devices without touch-tap jumps
    if (this.sensorStatus === 'active') return;
    if (rect.width <= 0 || rect.height <= 0) return;

    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((clientY - rect.top) / rect.height) * 2 - 1); // +Y up for WebGL
    this.targetX = Math.max(-1, Math.min(1, nx));
    this.targetY = Math.max(-1, Math.min(1, ny));
  }

  public resetPointerTarget(): void {
    if (this.sensorStatus === 'active') return;
    this.targetX = 0;
    this.targetY = 0;
  }

  private outVec: ParallaxVector = { x: 0, y: 0 };

  public isSettled(): boolean {
    return (
      Math.abs(this.targetX - this.currentX) < 0.0008 &&
      Math.abs(this.targetY - this.currentY) < 0.0008
    );
  }

  public step(dtSec: number): ParallaxVector {
    // Slow meditative exponential damping (floating inertia, zero jitter)
    const damping = 1 - Math.exp(-Math.min(0.1, Math.max(0, dtSec)) * 3.6);
    this.currentX += (this.targetX - this.currentX) * damping;
    this.currentY += (this.targetY - this.currentY) * damping;

    this.outVec.x = this.currentX;
    this.outVec.y = this.currentY;
    return this.outVec;
  }

  public getCurrent(): ParallaxVector {
    this.outVec.x = this.currentX;
    this.outVec.y = this.currentY;
    return this.outVec;
  }

  public dispose(): void {
    if (this.sensorListening) {
      window.removeEventListener('deviceorientation', this.handleOrientationBound, true);
      window.removeEventListener('orientationchange', this.handleScreenRotateBound);
      this.sensorListening = false;
    }
  }
}
