import { useEffect, useRef, type ReactNode, type RefObject } from 'react'

interface VisualizerProps {
  analyserRef: RefObject<AnalyserNode | null>
  active: boolean
  enabled: boolean
  color: string
  soft: string
}

interface Rgb {
  r: number
  g: number
  b: number
}

function parseRgb(hex: string, fallback: Rgb): Rgb {
  const clean = hex.replace('#', '')
  if (clean.length !== 6) return fallback
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  return Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b) ? { r, g, b } : fallback
}

const VERTEX_SHADER = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`

const FRAGMENT_SHADER = `#version 300 es
precision highp float;

uniform vec2 uRes;
uniform float uTime;
uniform float uBass;
uniform float uLowMid;
uniform float uMid;
uniform float uHigh;
uniform float uLevel;
uniform float uBeat;
uniform vec3 uAccent;
uniform float uSpec[64];

in vec2 vUv;
out vec4 outColor;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm3(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 3; i++) {
    v += a * noise(p);
    p = m * p * 2.03 + vec2(11.3, 7.7);
    a *= 0.5;
  }
  return v;
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = m * p * 2.02 + vec2(5.1, 9.2);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 res = uRes;
  vec2 p = (vUv - 0.5) * 2.0;
  float minDim = min(res.x, res.y);
  p.x *= res.x / minDim;
  p.y *= res.y / minDim;

  float t = uTime;
  float r = length(p);
  float ang = atan(p.y, p.x);

  vec3 cAccent = uAccent;
  vec3 cCream = vec3(1.0, 0.9, 0.76);
  vec3 cSage = vec3(0.48, 0.83, 0.68);
  vec3 cBlue = vec3(0.32, 0.58, 0.86);
  vec3 cRose = vec3(0.93, 0.56, 0.72);

  // Светлая морозная стеклянная подложка в тон «Саду за стеклом».
  vec3 bg = mix(vec3(0.87, 0.92, 0.95), vec3(0.955, 0.94, 0.895), smoothstep(0.0, 0.62, vUv.y));
  bg = mix(bg, vec3(0.925, 0.96, 0.935), smoothstep(0.4, 1.0, vUv.y) * 0.65);
  // Размытые пятна садовых огней за стеклом, медленно дрейфуют.
  vec2 blob1 = vec2(-0.58 + 0.07 * sin(t * 0.16), 0.46 + 0.05 * cos(t * 0.13));
  vec2 blob2 = vec2(0.62 + 0.06 * cos(t * 0.12), 0.5 + 0.06 * sin(t * 0.1));
  vec2 blob3 = vec2(0.5 + 0.08 * sin(t * 0.09 + 1.2), -0.55 + 0.05 * cos(t * 0.11));
  vec2 blob4 = vec2(-0.5 + 0.05 * cos(t * 0.1 + 0.8), -0.46 + 0.07 * sin(t * 0.12));
  bg = mix(bg, vec3(0.76, 0.89, 0.81), exp(-dot(p - blob1, p - blob1) * 2.4) * 0.55);
  bg = mix(bg, vec3(0.97, 0.84, 0.73), exp(-dot(p - blob2, p - blob2) * 2.8) * 0.52);
  bg = mix(bg, vec3(0.79, 0.86, 0.95), exp(-dot(p - blob3, p - blob3) * 2.6) * 0.5);
  bg = mix(bg, vec3(0.95, 0.83, 0.88), exp(-dot(p - blob4, p - blob4) * 2.8) * 0.45);
  // Едва заметные переливы и морозная фактура стекла.
  float bf = fbm3(p * 2.2 + vec2(t * 0.05, -t * 0.04) + vec2(3.1, 1.7));
  bg = mix(bg, vec3(0.985, 0.975, 0.95), smoothstep(0.4, 0.85, bf) * 0.22 * (0.6 + uLevel * 0.8));
  bg += (hash(gl_FragCoord.xy + fract(t) * 13.0) - 0.5) * 0.018;
  // Мягкая тень под каплей и тёплый отблеск на стекле.
  vec2 shadowP = p - vec2(0.015, 0.12);
  float dropShadow = exp(-(shadowP.x * shadowP.x * 2.6 + shadowP.y * shadowP.y * 9.0));
  bg *= 1.0 - dropShadow * 0.14;
  bg = mix(bg, cAccent, 0.07 * (0.5 + uBass * 0.5) * (1.0 - smoothstep(0.35, 0.85, r)));

  // Живой стеклянный контур: несколько бегущих по кругу лепестков-волн, дыхание и мелкая рябь.
  float liveAmp = 0.72 + uBass * 0.85 + uLevel * 0.45 + uBeat * 0.4;
  float contour =
      0.026 * sin(ang * 2.0 - t * 0.55)
    + 0.017 * sin(ang * 3.0 + t * 0.82 + 0.6)
    + 0.012 * sin(ang * 4.0 - t * 1.12 + 1.7)
    + 0.007 * sin(ang * 5.0 + t * 1.45) * (0.6 + uHigh * 1.4 + uBass * 0.35);
  float wobbleNoise = (fbm3(vec2(cos(ang), sin(ang)) * 2.2 + vec2(t * 0.22, -t * 0.16)) - 0.5)
    * (0.03 + uBass * 0.055 + uBeat * 0.025);
  float swell = 1.0 + 0.022 * sin(t * 0.75) + uBass * 0.11 + uLevel * 0.03 + uBeat * 0.035;
  // Капля меньше кольца и свободно шевелится внутри него, не задевая лучи.
  float R = 0.47 * swell
    + contour * liveAmp * 1.25
    + wobbleNoise * 1.2
    + 0.035 * uBass * sin(ang * 2.0 + t * 0.35);
  R = min(R, 0.63);
  float inside = 1.0 - smoothstep(R - 0.014, R + 0.014, r);

  // Текущая жидкость внутри капли: domain-warped fbm, который подхватывает ритм и тембр.
  vec2 q = p * (2.3 + uMid * 0.35);
  vec2 w1 = vec2(
    fbm3(q + vec2(0.0, t * 0.14)),
    fbm3(q + vec2(5.2, 1.3) - vec2(t * 0.1, 0.0))
  );
  vec2 w2 = vec2(
    fbm3(q * (1.45 + uHigh * 0.2) + w1 * (2.2 + uBass * 1.7) + vec2(1.7, 9.2) + vec2(t * 0.08, 0.0)),
    fbm3(q * (1.45 + uHigh * 0.2) + w1 * (2.2 + uBass * 1.7) + vec2(8.3, 2.8) - vec2(t * 0.06, 0.0))
  );
  float f = fbm(q * 1.15 + w2 * (1.9 + uLowMid * 0.9) + vec2(uBass * 0.35, uLowMid * 0.3));
  float g = fbm(q * 1.8 - w2 * (1.2 + uMid * 0.8) + vec2(4.1, 2.7) + vec2(uHigh * 0.35, uMid * 0.28));

  vec3 deepInk = vec3(0.018, 0.07, 0.085);
  vec3 liquid = mix(deepInk, mix(vec3(0.04, 0.22, 0.21), cBlue, smoothstep(0.25, 0.72, f)), smoothstep(0.26, 0.74, f));
  liquid = mix(liquid, cSage, smoothstep(0.4, 0.8, g + uLowMid * 0.12) * 0.7);
  liquid = mix(liquid, cRose, smoothstep(0.58, 0.9, f * g * 1.95) * 0.48);
  liquid = mix(liquid, cAccent, smoothstep(0.56, 0.9, g * 0.65 + (1.0 - f) * 0.5 + uBass * 0.12) * 0.5);
  liquid = mix(liquid, cCream, smoothstep(0.72, 0.95, g * 0.6 + f * 0.45 + uMid * 0.08) * 0.3);

  // Объём: свет сверху-слева, тень снизу-справа; яркость ощутимо следует за громкостью.
  float shade = clamp(0.62 + 0.5 * dot(p / max(R, 0.001), normalize(vec2(-0.5, -0.8))), 0.25, 1.15);
  liquid *= (0.66 + 0.46 * uLevel + 0.32 * uBass + 0.12 * uBeat) * shade;

  // Светящиеся прожилки-каустика и искры на высоких частотах.
  float vein = 1.0 - smoothstep(0.0, 0.065, abs(g - 0.5));
  float vein2 = 1.0 - smoothstep(0.0, 0.045, abs(f - 0.5));
  liquid += mix(cCream, cAccent, 0.4) * (vein * 0.22 + vein2 * 0.12) * (0.3 + uHigh * 1.55 + uMid * 0.4 + uBeat * 0.6);
  float sparkle = pow(max(0.0, 1.0 - abs(g - 0.5) * 8.0), 4.0);
  liquid += cCream * sparkle * (uHigh * 0.42 + uBeat * 0.16);

  // Внутренняя тень у стеклянного обода и тёплый свет из глубины.
  float edgeBand = smoothstep(R - 0.14, R - 0.004, r);
  liquid *= 1.0 - edgeBand * 0.46;
  // Тонкое радужное преломление вдоль внутреннего края.
  float refractionRim = edgeBand * (1.0 - edgeBand) * 4.0;
  liquid += mix(cBlue, cRose, 0.5 + 0.5 * sin(ang * 2.0 + t * 0.2)) * refractionRim * (0.2 + uMid * 0.4);
  float coreGlow = exp(-r * r * 18.0);
  liquid += mix(cCream, cAccent, 0.4) * coreGlow * (0.12 + uBass * 0.55 + uBeat * 0.4);
  float pearl = exp(-r * r * 220.0);
  liquid += vec3(1.0, 0.97, 0.9) * pearl * (0.32 + uBeat * 0.35 + uHigh * 0.2);

  vec3 col = mix(bg, liquid, inside);

  // Стеклянный обод: яркая дуга сверху-слева, пульс на бас и холодное преломление снаружи.
  float rimBand = 1.0 - smoothstep(0.0, 0.038, abs(r - R));
  float topArc = pow(max(0.0, cos(ang + 2.25)), 5.0);
  float bottomArc = pow(max(0.0, cos(ang - 0.85)), 8.0);
  col += mix(cCream, cAccent, 0.2) * rimBand * (0.1 + topArc * 0.8 + bottomArc * 0.2 + uBass * 0.4 + uBeat * 0.65);
  col += cBlue * (1.0 - smoothstep(0.0, 0.026, abs(r - R - 0.022))) * (0.05 + topArc * 0.16) * (1.0 - inside);

  // Мягкое тёплое гало вокруг капли на светлом стекле.
  float halo = exp(-max(0.0, r - R) * 6.5) * (1.0 - inside);
  col = mix(col, mix(cAccent, cSage, 0.45), halo * (0.08 + uBass * 0.18 + uBeat * 0.12));
  col = mix(col, cSage, exp(-max(0.0, r - R) * 3.2) * (1.0 - inside) * (0.025 + uLevel * 0.04));

  // Замкнутое спектральное кольцо: ровный круг-основа, 64 радиальных луча по частотам.
  float ringGap = 0.67;
  float rho = r - ringGap;
  float angleNorm = (atan(p.y, p.x) + 3.14159265) / 6.2831853;
  float cell = angleNorm * 64.0;
  int cellIndex = int(mod(floor(cell), 64.0));
  float local = fract(cell) - 0.5;
  float band = uSpec[cellIndex];
  // На пиках лучи дотягиваются до самых краёв квадратной подложки.
  float maxBar = 1.0 - ringGap;
  float barHeight = min(0.014 + band * 0.3 * (0.62 + uLevel * 0.5), maxBar);
  float angularMask = 1.0 - smoothstep(0.23, 0.34, abs(local));
  float radialNorm = rho / max(barHeight, 0.001);
  float radialMask = smoothstep(-0.02, 0.08, radialNorm) * (1.0 - smoothstep(0.9, 1.0, radialNorm));
  float barMask = angularMask * radialMask * step(0.0, rho);
  // Глубокие чернильно-стеклянные лучи с пастельным переливом по кругу.
  vec3 barInk = mix(vec3(0.09, 0.27, 0.24), vec3(0.07, 0.18, 0.22), clamp(radialNorm, 0.0, 1.0));
  vec3 barTint = mix(uAccent * 0.72, cBlue * 0.62, 0.5 + 0.5 * sin(ang * 2.0 - t * 0.25));
  barTint = mix(barTint, cSage * 0.55, 0.5 + 0.5 * sin(ang * 3.0 + t * 0.18));
  vec3 barColor = mix(barInk, barTint, 0.35 + 0.3 * clamp(radialNorm, 0.0, 1.0));
  float barAlpha = clamp(barMask * (0.55 + band * 0.42 + uBeat * 0.08), 0.0, 0.95);
  col = mix(col, barColor, barAlpha);
  // Тонкая замкнутая опорная окружность под лучами.
  float guide = 1.0 - smoothstep(0.0, 0.007, abs(rho));
  col = mix(col, vec3(0.1, 0.29, 0.26), guide * (0.38 + uBass * 0.22));
  // Мягкий цветной ореол кольца.
  col = mix(col, mix(uAccent, cSage, 0.5), exp(-abs(rho) * 16.0) * (0.05 + band * 0.05 + uBeat * 0.03));

  // Блики закалённого стекла: вытянутый сверху-слева и маленький снизу-справа.
  vec2 hp = p - vec2(-0.22, -0.27);
  hp = mat2(0.86, -0.5, 0.5, 0.86) * hp;
  hp /= vec2(0.26, 0.075);
  float hl = exp(-dot(hp, hp) * 1.8);
  float hlMask = 1.0 - smoothstep(R - 0.24, R - 0.05, r);
  col += cCream * hl * hlMask * (0.42 + uHigh * 0.08);
  vec2 hp2 = p - vec2(0.24, 0.3);
  hp2 = mat2(0.9, 0.42, -0.42, 0.9) * hp2;
  hp2 /= vec2(0.2, 0.055);
  col += mix(cRose, cAccent, 0.4) * exp(-dot(hp2, hp2) * 2.4) * hlMask * 0.16;

  // Лёгкая диагональная дымка по стеклу.
  float sheen = exp(-pow((p.x * 0.65 + p.y * 0.75 + 0.18) * 3.2, 2.0));
  col += cCream * sheen * inside * 0.045;

  // Мягкая стеклянная фаска у краёв подложки и лёгкий блик сверху-слева.
  col *= 1.0 - smoothstep(0.74, 1.12, r) * 0.07;
  col += vec3(1.0, 1.0, 0.97) * (1.0 - smoothstep(0.0, 0.05, min(1.0 - abs(p.x), 1.0 - abs(p.y)))) * 0.09;
  float plateSheen = exp(-pow((p.x * 0.62 + p.y * 0.78 + 0.42) * 2.4, 2.0));
  col += vec3(1.0, 1.0, 0.98) * plateSheen * 0.035;
  col += (hash(gl_FragCoord.xy + fract(t) * 13.0) - 0.5) * 0.009;
  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`

/**
 * «Жидкое стекло»: одна большая стеклянная капля в центре квадрата.
 * Внутри медленно перетекают чернила пастельных тонов (domain-warped fbm),
 * бас расширяет и подсвечивает каплю, высокие частоты дают рябь и искры.
 * Композиция сознательно центрирована: без бегущих бликов и мельтешения.
 */
export function Visualizer({ analyserRef, active, enabled, color, soft }: VisualizerProps): ReactNode {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    if (!enabled) return
    const canvas = canvasRef.current
    if (!canvas) return

    let reduced = false
    try {
      reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    } catch {
      reduced = false
    }

    const accent = parseRgb(color, { r: 216, g: 139, b: 103 })

    // --- WebGL-программа ---
    let gl: WebGL2RenderingContext | null = null
    let program: WebGLProgram | null = null
    let buffer: WebGLBuffer | null = null
    let uniforms: Record<string, WebGLUniformLocation | null> = {}

    try {
      gl = canvas.getContext('webgl2', { antialias: false, alpha: false })
    } catch {
      gl = null
    }

    if (gl) {
      const compile = (type: number, source: string): WebGLShader | null => {
        const shader = gl!.createShader(type)
        if (!shader) return null
        gl!.shaderSource(shader, source)
        gl!.compileShader(shader)
        if (!gl!.getShaderParameter(shader, gl!.COMPILE_STATUS)) {
          console.error('Visualizer shader:', gl!.getShaderInfoLog(shader))
          gl!.deleteShader(shader)
          return null
        }
        return shader
      }
      const vertex = compile(gl.VERTEX_SHADER, VERTEX_SHADER)
      const fragment = compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER)
      if (vertex && fragment) {
        program = gl.createProgram()
        if (program) {
          gl.attachShader(program, vertex)
          gl.attachShader(program, fragment)
          gl.bindAttribLocation(program, 0, 'aPos')
          gl.linkProgram(program)
          if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            console.error('Visualizer link:', gl.getProgramInfoLog(program))
            program = null
          }
        }
        gl.deleteShader(vertex)
        gl.deleteShader(fragment)
      }
      if (program) {
        buffer = gl.createBuffer()
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
        gl.enableVertexAttribArray(0)
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
        uniforms = {
          uRes: gl.getUniformLocation(program, 'uRes'),
          uTime: gl.getUniformLocation(program, 'uTime'),
          uBass: gl.getUniformLocation(program, 'uBass'),
          uLowMid: gl.getUniformLocation(program, 'uLowMid'),
          uMid: gl.getUniformLocation(program, 'uMid'),
          uHigh: gl.getUniformLocation(program, 'uHigh'),
          uLevel: gl.getUniformLocation(program, 'uLevel'),
          uBeat: gl.getUniformLocation(program, 'uBeat'),
          uAccent: gl.getUniformLocation(program, 'uAccent'),
          uSpec: gl.getUniformLocation(program, 'uSpec[0]') ?? gl.getUniformLocation(program, 'uSpec')
        }
      } else {
        gl = null
      }
    }

    const context2d = gl ? null : canvas.getContext('2d')
    if (!gl && !context2d) return

    let frame = 0
    let width = 0
    let height = 0
    let data: Uint8Array<ArrayBuffer> | null = null
    let lastTime = 0
    let phase = 0
    let flash = 0
    const smoothed = { bass: 0.05, lowMid: 0.04, mid: 0.04, high: 0.03, level: 0.04 }
    const specSmooth = new Float32Array(64).fill(0.08)

    const resize = (): void => {
      const rect = canvas.getBoundingClientRect()
      width = Math.max(1, rect.width)
      height = Math.max(1, rect.height)
      const ratio = Math.min(1.35, window.devicePixelRatio || 1)
      canvas.width = Math.max(1, Math.floor(width * ratio))
      canvas.height = Math.max(1, Math.floor(height * ratio))
      if (gl) gl.viewport(0, 0, canvas.width, canvas.height)
      if (reduced) draw(performance.now())
    }
    resize()
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null
    observer?.observe(canvas)

    const smoothTo = (current: number, target: number): number => {
      const rate = target > current ? 0.42 : 0.09
      return current + (target - current) * rate
    }

    const drawFallback = (time: number): void => {
      if (!context2d) return
      const unit = Math.min(width, height)
      const cx = width / 2
      const cy = height / 2
      const bg = context2d.createLinearGradient(0, 0, width, height)
      bg.addColorStop(0, '#edf5ef')
      bg.addColorStop(0.55, '#f5efe6')
      bg.addColorStop(1, '#e5edf2')
      context2d.fillStyle = bg
      context2d.fillRect(0, 0, width, height)

      const radius = unit * (0.24 + smoothed.bass * 0.028 + flash * 0.01)
      const orb = context2d.createRadialGradient(cx - radius * 0.28, cy - radius * 0.32, radius * 0.04, cx, cy, radius)
      orb.addColorStop(0, 'rgba(247, 218, 181, 0.95)')
      orb.addColorStop(0.32, 'rgba(94, 132, 176, 0.9)')
      orb.addColorStop(0.68, 'rgba(43, 108, 96, 0.94)')
      orb.addColorStop(1, 'rgba(10, 38, 40, 0.96)')
      context2d.beginPath()
      context2d.arc(cx, cy, radius, 0, Math.PI * 2)
      context2d.fillStyle = orb
      context2d.fill()

      const drift = time * 0.0002
      for (let blob = 0; blob < 3; blob += 1) {
        const angle = drift + (blob / 3) * Math.PI * 2
        const bx = cx + Math.cos(angle) * radius * 0.35
        const by = cy + Math.sin(angle) * radius * 0.35
        const blobR = radius * (0.5 + 0.1 * Math.sin(time * 0.0007 + blob))
        const g = context2d.createRadialGradient(bx, by, 0, bx, by, blobR)
        g.addColorStop(0, blob === 0 ? 'rgba(247, 218, 181, 0.34)' : blob === 1 ? 'rgba(224, 168, 190, 0.28)' : 'rgba(157, 214, 191, 0.3)')
        g.addColorStop(1, 'rgba(0, 0, 0, 0)')
        context2d.save()
        context2d.beginPath()
        context2d.arc(cx, cy, radius, 0, Math.PI * 2)
        context2d.clip()
        context2d.fillStyle = g
        context2d.fillRect(cx - radius, cy - radius, radius * 2, radius * 2)
        context2d.restore()
      }

      context2d.beginPath()
      context2d.arc(cx, cy, radius, 0, Math.PI * 2)
      context2d.strokeStyle = 'rgba(247, 218, 181, 0.55)'
      context2d.lineWidth = 2
      context2d.stroke()

      context2d.save()
      context2d.translate(cx - radius * 0.34, cy - radius * 0.42)
      context2d.rotate(-0.5)
      context2d.beginPath()
      context2d.ellipse(0, 0, radius * 0.42, radius * 0.13, 0, 0, Math.PI * 2)
      context2d.fillStyle = 'rgba(255, 248, 235, 0.22)'
      context2d.fill()
      context2d.restore()
    }

    const draw = (time: number): void => {
      if (width <= 1 || height <= 1) {
        if (!reduced) frame = requestAnimationFrame(draw)
        return
      }
      const delta = lastTime === 0 ? 16 : Math.min(64, Math.max(0, time - lastTime))
      lastTime = time

      const analyser = analyserRef.current
      if (analyser && active) {
        if (!data || data.length !== analyser.frequencyBinCount) {
          data = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount))
        }
        analyser.getByteFrequencyData(data)
      }

      const average = (fromFraction: number, toFraction: number): number => {
        if (!data || !active) return 0
        const start = Math.max(0, Math.floor(fromFraction * data.length))
        const end = Math.min(data.length, Math.max(start + 1, Math.floor(toFraction * data.length)))
        let sum = 0
        for (let index = start; index < end; index += 1) sum += data[index]
        return Math.min(1, (sum / (end - start) / 255) * 1.9)
      }

      let rawBass = average(0.01, 0.1)
      let rawLowMid = average(0.1, 0.22)
      let rawMid = average(0.22, 0.48)
      let rawHigh = average(0.48, 0.78)
      let rawLevel = average(0.01, 0.85)
      if (active && rawBass + rawMid + rawHigh < 0.02) {
        const synth = (speed: number, offset: number): number => 0.5 + 0.5 * Math.sin(time / speed + offset)
        const beatPulse = Math.pow(0.5 + 0.5 * Math.sin(time / 230), 3)
        rawBass = 0.26 + 0.34 * synth(520, 0) + 0.2 * beatPulse
        rawLowMid = 0.22 + 0.22 * synth(780, 1.4)
        rawMid = 0.2 + 0.26 * synth(1050, 2.2) + 0.1 * beatPulse
        rawHigh = 0.16 + 0.28 * synth(430, 0.7) * synth(1400, 1.1)
        rawLevel = 0.24 + 0.26 * synth(850, 0.5) + 0.12 * beatPulse
      }
      if (!active) {
        const idle = 0.055 + 0.02 * Math.sin(time / 1800)
        rawBass = idle * 0.8
        rawLowMid = idle
        rawMid = idle * 0.9
        rawHigh = idle * 0.7
        rawLevel = idle * 0.85
      }

      const onset = active && !reduced ? Math.max(0, rawBass - smoothed.bass) : 0
      if (reduced) {
        Object.assign(smoothed, { bass: rawBass, lowMid: rawLowMid, mid: rawMid, high: rawHigh, level: rawLevel })
        flash = 0
      } else {
        smoothed.bass = smoothTo(smoothed.bass, rawBass)
        smoothed.lowMid = smoothTo(smoothed.lowMid, rawLowMid)
        smoothed.mid = smoothTo(smoothed.mid, rawMid)
        smoothed.high = smoothTo(smoothed.high, rawHigh)
        smoothed.level = smoothTo(smoothed.level, rawLevel)
        const targetFlash = Math.min(1, onset * 4.2 + rawBass * 0.12)
        const flashRate = targetFlash > flash ? 0.26 : 0.04
        flash += (targetFlash - flash) * (1 - Math.pow(1 - flashRate, delta / 16))
        // Течение и контур заметно оживают с громкостью и басом, в тишине плавно дышат.
        phase += delta * (0.0002 + smoothed.level * 0.0015 + smoothed.bass * 0.0005)
      }

      // Спектр для кольца: 64 луча, симметрично отражённых от баса к высоким.
      for (let index = 0; index < 64; index += 1) {
        const mirrored = index <= 32 ? index : 64 - index
        const fraction = Math.pow(mirrored / 32, 1.35) * 0.82
        let value = 0
        if (data && active) {
          const start = Math.min(data.length - 1, Math.floor(fraction * data.length))
          const end = Math.min(data.length, start + 3)
          let sum = 0
          for (let bin = start; bin < end; bin += 1) sum += data[bin]
          value = Math.min(1, (sum / (end - start) / 255) * 1.75)
        } else if (active) {
          value = 0.16 + 0.2 * Math.abs(Math.sin(time / 700 + mirrored * 0.55))
        } else {
          value = 0.07 + 0.035 * Math.abs(Math.sin(time / 1700 + mirrored * 0.5))
        }
        if (reduced) {
          specSmooth[index] = value
        } else {
          const rate = value > specSmooth[index] ? 0.5 : 0.12
          specSmooth[index] += (value - specSmooth[index]) * (1 - Math.pow(1 - rate, delta / 16))
        }
      }

      if (gl && program) {
        gl.useProgram(program)
        gl.viewport(0, 0, canvas.width, canvas.height)
        gl.uniform2f(uniforms.uRes, canvas.width, canvas.height)
        gl.uniform1f(uniforms.uTime, reduced ? 2.4 : phase)
        gl.uniform1f(uniforms.uBass, smoothed.bass)
        gl.uniform1f(uniforms.uLowMid, smoothed.lowMid)
        gl.uniform1f(uniforms.uMid, smoothed.mid)
        gl.uniform1f(uniforms.uHigh, smoothed.high)
        gl.uniform1f(uniforms.uLevel, smoothed.level)
        gl.uniform1f(uniforms.uBeat, flash)
        gl.uniform3f(uniforms.uAccent, accent.r / 255, accent.g / 255, accent.b / 255)
        if (uniforms.uSpec) gl.uniform1fv(uniforms.uSpec, specSmooth)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      } else {
        drawFallback(time)
      }

      if (!reduced) frame = requestAnimationFrame(draw)
    }

    frame = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(frame)
      observer?.disconnect()
      if (gl) {
        if (buffer) gl.deleteBuffer(buffer)
        if (program) gl.deleteProgram(program)
      }
    }
  }, [active, enabled, color, soft, analyserRef])

  if (!enabled) return null
  return <canvas ref={canvasRef} className="gg-cover gg-cover-visualizer" aria-label="Визуализатор музыки" role="img" />
}
