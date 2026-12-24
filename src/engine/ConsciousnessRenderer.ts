import {
  ARTWORK_LIGHT_URL,
  ARTWORK_REFLECTION_URL,
  type AnimationParams,
} from '../types';
import type { ParallaxVector } from './ParallaxController';
import type { RotationInteractionState } from './RotationInteractionController';
import { FRAGMENT_SHADER_SOURCE, VERTEX_SHADER_SOURCE } from './shaderSource';

export type RendererBackend = 'webgl2' | 'canvas2d';

interface UniformLocations {
  uTexA: WebGLUniformLocation | null;
  uTexB: WebGLUniformLocation | null;
  uAspectA: WebGLUniformLocation | null;
  uAspectB: WebGLUniformLocation | null;
  uCanvasAspect: WebGLUniformLocation | null;
  uPhase: WebGLUniformLocation | null;
  uRotationTurns: WebGLUniformLocation | null;
  uRotation: WebGLUniformLocation | null;
  uInfiniteZoom: WebGLUniformLocation | null;
  uColorFlow: WebGLUniformLocation | null;
  uBreath: WebGLUniformLocation | null;
  uParallax: WebGLUniformLocation | null;
  uParallaxDepth: WebGLUniformLocation | null;
  uAudioPulse: WebGLUniformLocation | null;
  uReducedMotion: WebGLUniformLocation | null;
  uInteractiveAngle: WebGLUniformLocation | null;
  uInteractiveSpin: WebGLUniformLocation | null;
}

export class ConsciousnessRenderer {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | null = null;
  private ctx2d: CanvasRenderingContext2D | null = null;
  private program: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private buffer: WebGLBuffer | null = null;
  private texA: WebGLTexture | null = null;
  private texB: WebGLTexture | null = null;
  private uniforms: UniformLocations | null = null;

  private imgA: HTMLImageElement | null = null;
  private imgB: HTMLImageElement | null = null;
  private aspectA = 9 / 16;
  private aspectB = 16 / 9;

  private backend: RendererBackend = 'webgl2';
  private contextLost = false;
  private ready = false;

  private handleContextLost: (e: Event) => void;
  private handleContextRestored: () => void;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.handleContextLost = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
    };
    this.handleContextRestored = () => {
      this.contextLost = false;
      this.setupWebGLResources();
      if (this.imgA && this.imgB) {
        this.uploadTextures(this.imgA, this.imgB);
      }
    };
  }

  public getBackend(): RendererBackend {
    return this.backend;
  }

  public isReady(): boolean {
    return this.ready;
  }

  public async init(): Promise<void> {
    const [imgA, imgB] = await Promise.all([
      this.loadImage(ARTWORK_REFLECTION_URL),
      this.loadImage(ARTWORK_LIGHT_URL),
    ]);

    this.imgA = imgA;
    this.imgB = imgB;
    this.aspectA = imgA.naturalWidth / Math.max(1, imgA.naturalHeight);
    this.aspectB = imgB.naturalWidth / Math.max(1, imgB.naturalHeight);

    const gl = this.canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: 'default',
    });

    if (gl && this.initWebGL(gl)) {
      this.backend = 'webgl2';
      this.uploadTextures(imgA, imgB);
      this.canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
      this.canvas.addEventListener('webglcontextrestored', this.handleContextRestored, false);
    } else {
      this.backend = 'canvas2d';
      this.ctx2d = this.canvas.getContext('2d');
    }

    this.ready = true;
  }

  private loadImage(url: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`Bild konnte nicht geladen werden: ${url}`));
      img.src = url;
    });
  }

  private initWebGL(gl: WebGL2RenderingContext): boolean {
    this.gl = gl;
    return this.setupWebGLResources();
  }

  private setupWebGLResources(): boolean {
    const gl = this.gl;
    if (!gl) return false;

    const vert = this.compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SOURCE);
    const frag = this.compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SOURCE);
    if (!vert || !frag) {
      if (vert) gl.deleteShader(vert);
      if (frag) gl.deleteShader(frag);
      return false;
    }

    const program = gl.createProgram();
    if (!program) return false;
    gl.attachShader(program, vert);
    gl.attachShader(program, frag);
    gl.linkProgram(program);

    gl.deleteShader(vert);
    gl.deleteShader(frag);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error('WebGL2 program link failed:', gl.getProgramInfoLog(program));
      gl.deleteProgram(program);
      return false;
    }

    this.program = program;

    const vao = gl.createVertexArray();
    const buffer = gl.createBuffer();
    if (!vao || !buffer) return false;

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    const quad = new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]);
    gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);

    const posLoc = gl.getAttribLocation(program, 'aPosition');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    this.vao = vao;
    this.buffer = buffer;

    this.uniforms = {
      uTexA: gl.getUniformLocation(program, 'uTexA'),
      uTexB: gl.getUniformLocation(program, 'uTexB'),
      uAspectA: gl.getUniformLocation(program, 'uAspectA'),
      uAspectB: gl.getUniformLocation(program, 'uAspectB'),
      uCanvasAspect: gl.getUniformLocation(program, 'uCanvasAspect'),
      uPhase: gl.getUniformLocation(program, 'uPhase'),
      uRotationTurns: gl.getUniformLocation(program, 'uRotationTurns'),
      uRotation: gl.getUniformLocation(program, 'uRotation'),
      uInfiniteZoom: gl.getUniformLocation(program, 'uInfiniteZoom'),
      uColorFlow: gl.getUniformLocation(program, 'uColorFlow'),
      uBreath: gl.getUniformLocation(program, 'uBreath'),
      uParallax: gl.getUniformLocation(program, 'uParallax'),
      uParallaxDepth: gl.getUniformLocation(program, 'uParallaxDepth'),
      uAudioPulse: gl.getUniformLocation(program, 'uAudioPulse'),
      uReducedMotion: gl.getUniformLocation(program, 'uReducedMotion'),
      uInteractiveAngle: gl.getUniformLocation(program, 'uInteractiveAngle'),
      uInteractiveSpin: gl.getUniformLocation(program, 'uInteractiveSpin'),
    };

    return true;
  }

  private compileShader(
    gl: WebGL2RenderingContext,
    type: number,
    source: string
  ): WebGLShader | null {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.error('WebGL2 shader compile failed:', gl.getShaderInfoLog(shader));
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  private uploadTextures(imgA: HTMLImageElement, imgB: HTMLImageElement): void {
    const gl = this.gl;
    if (!gl) return;

    const createTex = (img: HTMLImageElement): WebGLTexture | null => {
      const tex = gl.createTexture();
      if (!tex) return null;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
      return tex;
    };

    if (this.texA) gl.deleteTexture(this.texA);
    if (this.texB) gl.deleteTexture(this.texB);

    this.texA = createTex(imgA);
    this.texB = createTex(imgB);
  }

  public render(
    phase: number,
    params: AnimationParams,
    reducedMotion: boolean,
    parallax: ParallaxVector = { x: 0, y: 0 },
    audioPulse = 0,
    interactiveRotation: RotationInteractionState = { angle: 0, spinRate: 0 }
  ): void {
    if (!this.ready || this.contextLost) return;

    const normalizedPhase = ((phase % 1) + 1) % 1;
    const clampedPulse = Math.max(0, Math.min(1, audioPulse));

    if (this.backend === 'webgl2' && this.gl && this.program && this.vao && this.uniforms) {
      const gl = this.gl;
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.useProgram(this.program);
      gl.bindVertexArray(this.vao);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.texA);
      gl.uniform1i(this.uniforms.uTexA, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.texB);
      gl.uniform1i(this.uniforms.uTexB, 1);

      gl.uniform1f(this.uniforms.uAspectA, this.aspectA);
      gl.uniform1f(this.uniforms.uAspectB, this.aspectB);
      gl.uniform1f(this.uniforms.uCanvasAspect, this.canvas.width / Math.max(1, this.canvas.height));
      gl.uniform1f(this.uniforms.uPhase, normalizedPhase);
      gl.uniform1f(this.uniforms.uRotationTurns, params.rotationTurns);
      gl.uniform1f(this.uniforms.uRotation, params.rotationIntensity);
      gl.uniform1f(this.uniforms.uInfiniteZoom, params.infiniteZoom);
      gl.uniform1f(this.uniforms.uColorFlow, params.colorFlow);
      gl.uniform1f(this.uniforms.uBreath, params.breathDepth);
      gl.uniform2f(this.uniforms.uParallax, parallax.x, parallax.y);
      gl.uniform1f(this.uniforms.uParallaxDepth, params.parallaxDepth);
      gl.uniform1f(this.uniforms.uAudioPulse, clampedPulse);
      gl.uniform1f(this.uniforms.uReducedMotion, reducedMotion ? 1.0 : 0.0);
      gl.uniform1f(this.uniforms.uInteractiveAngle, interactiveRotation.angle);
      gl.uniform1f(this.uniforms.uInteractiveSpin, interactiveRotation.spinRate);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.bindVertexArray(null);
      return;
    }

    this.renderFallback2D(
      normalizedPhase,
      params,
      reducedMotion,
      parallax,
      clampedPulse,
      interactiveRotation
    );
  }

  private renderFallback2D(
    phase: number,
    params: AnimationParams,
    reducedMotion: boolean,
    parallax: ParallaxVector,
    audioPulse: number,
    interactiveRotation: RotationInteractionState
  ): void {
    const ctx = this.ctx2d;
    if (!ctx || !this.imgA || !this.imgB) return;

    const w = this.canvas.width;
    const h = this.canvas.height;
    const shortSide = Math.min(w, h);
    const cx = w * 0.5;
    const cy = h * 0.5;
    const motion = reducedMotion ? 0.12 : 1.0;
    const tau = Math.PI * 2;
    const ang = phase * tau;
    const morph = 0.5 - 0.5 * Math.cos(ang * 2);
    const breath = Math.sin(ang * 8) * params.breathDepth * motion;
    const px = parallax.x * params.parallaxDepth * motion * shortSide;
    const py = -parallax.y * params.parallaxDepth * motion * shortSide; // Canvas Y-down

    ctx.save();
    ctx.fillStyle = '#050507';
    ctx.fillRect(0, 0, w, h);

    // Layer 1: Outer rotating backdrop (subtle background parallax)
    const outerScale = 1.45 + 0.04 * breath;
    const drawCover = (
      img: HTMLImageElement,
      alpha: number,
      rotation: number,
      scale: number,
      ox: number,
      oy: number,
      flipX = false
    ) => {
      if (alpha <= 0.002) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(cx + ox, cy + oy);
      ctx.rotate(rotation);
      ctx.scale(flipX ? -scale : scale, scale);
      const imgAspect = img.naturalWidth / Math.max(1, img.naturalHeight);
      const canvasAspect = w / h;
      let drawW = w;
      let drawH = h;
      if (imgAspect > canvasAspect) {
        drawH = h;
        drawW = h * imgAspect;
      } else {
        drawW = w;
        drawH = w / imgAspect;
      }
      ctx.drawImage(img, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
      ctx.restore();
    };

    const outerRot = (-ang * params.rotationTurns + interactiveRotation.angle) * motion;
    const midRot = (ang * params.rotationTurns - interactiveRotation.angle * 0.72) * motion;
    const spinLean =
      Math.max(-0.18, Math.min(0.18, interactiveRotation.spinRate * 0.085)) * motion;

    const zoomStrength = Math.max(0, Math.min(1.5, params.infiniteZoom)) * motion;
    const z1 = (phase * 3) % 1;
    const z2 = (phase * 3 + 0.5) % 1;
    const w2 = 0.5 + 0.5 * Math.cos(z1 * tau);
    const w1 = 1 - w2;
    const d1 = z1 - 0.5;
    const d2 = z2 - 0.5;

    const outerSpan = 0.92 * zoomStrength;
    const outerSpiral = -0.44 * zoomStrength;
    const outerScale1 = outerScale * Math.pow(2, d1 * outerSpan);
    const outerScale2 = outerScale * Math.pow(2, d2 * outerSpan);
    drawCover(this.imgA, (1 - morph) * w1, outerRot + d1 * outerSpiral, outerScale1, -px * 0.018, -py * 0.018);
    drawCover(this.imgB, morph * w1, outerRot + d1 * outerSpiral, outerScale1, -px * 0.018, -py * 0.018);
    drawCover(this.imgA, (1 - morph) * w2, outerRot + d2 * outerSpiral, outerScale2, -px * 0.018, -py * 0.018);
    drawCover(this.imgB, morph * w2, outerRot + d2 * outerSpiral, outerScale2, -px * 0.018, -py * 0.018);

    // Layer 2: Middle counter-rotating portal ring with harmonic counter-spiral zoom
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx + px * 0.008, cy + py * 0.008, shortSide * 0.44, 0, tau);
    ctx.clip();
    const midBaseScale = 1.18 + 0.05 * breath;
    const midSpan = 0.84 * zoomStrength;
    const midSpiral = 0.48 * zoomStrength;
    const midScale1 = midBaseScale * Math.pow(2, d1 * midSpan);
    const midScale2 = midBaseScale * Math.pow(2, d2 * midSpan);
    drawCover(this.imgA, (1 - morph) * 0.72 * w1, midRot + d1 * midSpiral, midScale1, px * 0.008, py * 0.008);
    drawCover(this.imgB, morph * 0.72 * w1, midRot + d1 * midSpiral, midScale1, px * 0.008, py * 0.008);
    drawCover(this.imgA, (1 - morph) * 0.72 * w2, midRot + d2 * midSpiral, midScale2, px * 0.008, py * 0.008);
    drawCover(this.imgB, morph * 0.72 * w2, midRot + d2 * midSpiral, midScale2, px * 0.008, py * 0.008);
    ctx.restore();

    // Layer 3: Inner upright breathing silhouette core with serene left-right glide & mirror crossfade
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx + px * 0.024, cy + py * 0.024, shortSide * 0.31, 0, tau);
    ctx.clip();
    const sway = Math.sin(ang * 2) * 0.05 * params.rotationIntensity * motion + spinLean;
    const sideWave = 0.5 - 0.5 * Math.cos(ang);
    const figGroundRaw = 0.5 - 0.5 * Math.cos(ang * 3);
    const coreScale = 1.0 + 0.06 * breath + 0.035 * figGroundRaw * motion;
    const driftPx = 0.048 * shortSide * motion;
    const leftOx = px * 0.024 + sideWave * driftPx;
    const rightOx = px * 0.024 - (1 - sideWave) * driftPx;

    drawCover(this.imgA, (1 - morph) * (1 - sideWave), sway, coreScale, leftOx, py * 0.024, false);
    drawCover(this.imgB, morph * (1 - sideWave), sway, coreScale, leftOx, py * 0.024, false);
    drawCover(this.imgA, (1 - morph) * sideWave, -sway, coreScale, rightOx, py * 0.024, true);
    drawCover(this.imgB, morph * sideWave, -sway, coreScale, rightOx, py * 0.024, true);

    // Delicate rising painterly cloud wisps drifting across the inner portal in 2D fallback
    const cloudStrength = (0.25 + 0.75 * Math.min(1.5, params.colorFlow)) * motion;
    if (cloudStrength > 0.02) {
      const portalCx = cx + px * 0.024;
      const portalCy = cy + py * 0.024;
      const portalR = shortSide * 0.31;
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < 3; i++) {
        const life = (phase * 3 + i / 3) % 1;
        const fade = Math.sin(life * Math.PI);
        const driftX = Math.sin(ang + i * 2.1) * portalR * 0.38;
        const driftY = (0.55 - life * 1.15) * portalR;
        const puffR = portalR * (0.42 + 0.16 * (i % 2));
        const alpha = (0.11 * fade * cloudStrength).toFixed(3);
        const tint =
          morph > 0.5
            ? `rgba(255, 218, 148, ${alpha})`
            : `rgba(210, 224, 245, ${alpha})`;
        const g = ctx.createRadialGradient(
          portalCx + driftX,
          portalCy + driftY,
          0,
          portalCx + driftX,
          portalCy + driftY,
          puffR
        );
        g.addColorStop(0, tint);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(portalCx - portalR, portalCy - portalR, portalR * 2, portalR * 2);
      }
      ctx.restore();
    }
    ctx.restore();

    // Subtle music-reactive portal rim radiance in 2D fallback
    if (audioPulse > 0.01) {
      const gx = cx + px * 0.024;
      const gy = cy + py * 0.024;
      const grad = ctx.createRadialGradient(gx, gy, shortSide * 0.16, gx, gy, shortSide * 0.42);
      const glowAlpha = (0.14 * audioPulse * motion).toFixed(3);
      const glowColor = morph > 0.5 ? `rgba(235, 178, 92, ${glowAlpha})` : `rgba(110, 170, 235, ${glowAlpha})`;
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.55, glowColor);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    ctx.restore();
  }

  public dispose(): void {
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);

    if (this.gl) {
      if (this.texA) this.gl.deleteTexture(this.texA);
      if (this.texB) this.gl.deleteTexture(this.texB);
      if (this.buffer) this.gl.deleteBuffer(this.buffer);
      if (this.vao) this.gl.deleteVertexArray(this.vao);
      if (this.program) this.gl.deleteProgram(this.program);
    }

    this.gl = null;
    this.ctx2d = null;
    this.ready = false;
  }
}
