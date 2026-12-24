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

/** With `pair`, the lower half of each frame says where the picture is solid. */
function createRenderer(canvas: HTMLCanvasElement, pair: boolean) {
  const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true, alpha: pair, antialias: false });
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
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(target, gl.createTexture());
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(target, p, gl.LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(target, p, gl.CLAMP_TO_EDGE);
  };
  texture(0, gl.TEXTURE_2D);
  texture(1, gl.TEXTURE_3D);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
  gl.uniform1i(gl.getUniformLocation(prog, "frame"), 0);
  gl.uniform1i(gl.getUniformLocation(prog, "lut"), 1);
  gl.uniform1i(gl.getUniformLocation(prog, "pair"), pair ? 1 : 0);
  const split = gl.getUniformLocation(prog, "split");
  return {
    setGrade(g: Grade) {
      gl.activeTexture(gl.TEXTURE1);
      gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB16F, LUT_SIZE, LUT_SIZE, LUT_SIZE, 0, gl.RGB, gl.FLOAT, buildLut(g));
    },
    setSplit: (x: number) => gl.uniform1f(split, x),
    draw(source: TexImageSource) {
      gl.activeTexture(gl.TEXTURE0);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, source);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}

/** Returns a canvas ref and a stable draw(frame); repaints the last frame when the grade changes. */
export function useGradeCanvas(grade: Grade, split: number, pair = false) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<ReturnType<typeof createRenderer> | null>(null);
  const last = useRef<TexImageSource | null>(null);
  const latest = useRef({ grade, split });
  latest.current = { grade, split };

  const draw = useCallback((source: TexImageSource) => {
    last.current = source;
    if (source instanceof HTMLVideoElement && source.readyState < 2) return;
    if (!canvas.current) return;
    if (!renderer.current) {
      renderer.current = createRenderer(canvas.current, pair);
      renderer.current.setGrade(latest.current.grade);
      renderer.current.setSplit(latest.current.split);
    }
    renderer.current.draw(source);
  }, []);

  useEffect(() => {
    renderer.current?.setGrade(grade);
    if (last.current) draw(last.current);
  }, [grade, draw]);
  useEffect(() => {
    renderer.current?.setSplit(split);
    if (last.current) draw(last.current);
  }, [split, draw]);
  return { canvas, draw };
}
