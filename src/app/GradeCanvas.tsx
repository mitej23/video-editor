import { useCallback, useEffect, useRef } from "react";
import { LUT_SIZE, buildLut, type Grade } from "../core/grade.ts";

const VERT = `#version 300 es
out vec2 uv;
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); uv = vec2(p.x, 1.0 - p.y); gl_Position = vec4(p * 2.0 - 1.0, 0, 1); }`;
const FRAG = `#version 300 es
precision highp float; precision highp sampler3D;
in vec2 uv; out vec4 o;
uniform sampler2D frame; uniform sampler3D lut; uniform float split; uniform bool pair;
void main(){
  vec3 c = texture(frame, pair ? vec2(uv.x, uv.y * 0.5) : uv).rgb;
  if (uv.x >= split) {
    c = texture(lut, c * ${(LUT_SIZE - 1) / LUT_SIZE} + ${0.5 / LUT_SIZE}).rgb;
    // Under half a step of noise hides banding in skies.
    c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.98 / 255.0;
  }
  float a = pair ? texture(frame, vec2(uv.x, 0.5 + uv.y * 0.5)).r : 1.0;
  o = vec4(c * a, a);
}`;

type Paint = { source: TexImageSource; lut: WebGLTexture; split: number; pair: boolean; width: number; height: number };
/** One WebGL context colours every picture. Browsers only keep about 16 alive, and a video with many layers needs more. */
function createPainter() {
  const canvas = document.createElement("canvas"), gl = canvas.getContext("webgl2", { alpha: true, antialias: false });
  if (!gl) throw new Error("This browser cannot show the graded picture because WebGL2 is unavailable.");
  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src); gl.compileShader(sh); gl.attachShader(prog, sh);
  }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? "Shader failed");
  gl.useProgram(prog);
  const texture = (unit: number, target: number) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(target, t);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(target, p, gl.LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(target, p, gl.CLAMP_TO_EDGE);
    return t;
  };
  texture(0, gl.TEXTURE_2D);
  const at = (name: string) => gl.getUniformLocation(prog, name), split = at("split"), pair = at("pair");
  gl.uniform1i(at("frame"), 0); gl.uniform1i(at("lut"), 1);
  return {
    lost: () => gl.isContextLost(),
    lut(g: Grade) {
      const t = texture(1, gl.TEXTURE_3D);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
      gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB16F, LUT_SIZE, LUT_SIZE, LUT_SIZE, 0, gl.RGB, gl.FLOAT, buildLut(g));
      return t;
    },
    drop: (t: WebGLTexture) => gl.deleteTexture(t),
    paint(to: CanvasRenderingContext2D, x: Paint) {
      const { width: w, height: h } = x;
      // Only ever grows, so pictures of different sizes do not resize it on every frame.
      if (canvas.width < w || canvas.height < h) { canvas.width = Math.max(canvas.width, w); canvas.height = Math.max(canvas.height, h); }
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_3D, x.lut);
      gl.activeTexture(gl.TEXTURE0); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, x.source);
      gl.uniform1f(split, x.split); gl.uniform1i(pair, x.pair ? 1 : 0);
      gl.viewport(0, 0, w, h); gl.drawArrays(gl.TRIANGLES, 0, 3);
      to.globalCompositeOperation = "copy"; to.drawImage(canvas, 0, canvas.height - h, w, h, 0, 0, w, h);
    },
  };
}
let shared: ReturnType<typeof createPainter> | null = null;
const painter = () => (shared && !shared.lost() ? shared : (shared = createPainter()));

/** Returns a canvas ref and a stable draw(frame); repaints the last frame when the grade changes. With `pair`, the lower half of each frame says where the picture is solid. */
export function useGradeCanvas(grade: Grade, split: number, pair = false) {
  const canvas = useRef<HTMLCanvasElement>(null), last = useRef<TexImageSource | null>(null), latest = useRef({ grade, split });
  const lut = useRef<{ by: ReturnType<typeof createPainter>; of: Grade; texture: WebGLTexture } | null>(null);
  latest.current = { grade, split };

  const draw = useCallback((source: TexImageSource) => {
    last.current = source;
    if (source instanceof HTMLVideoElement && source.readyState < 2) return;
    const c = canvas.current, to = c?.getContext("2d"); if (!c || !to) return;
    const by = painter(), { grade, split } = latest.current;
    if (lut.current?.by !== by || lut.current.of !== grade) { lut.current?.by.drop(lut.current.texture); lut.current = { by, of: grade, texture: by.lut(grade) }; }
    by.paint(to, { source, lut: lut.current.texture, split, pair, width: c.width, height: c.height });
  }, [pair]);

  useEffect(() => { if (last.current) draw(last.current); }, [grade, split, draw]);
  useEffect(() => () => { lut.current?.by.drop(lut.current.texture); lut.current = null; }, []);
  return { canvas, draw };
}
