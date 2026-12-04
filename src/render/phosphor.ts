export const phosphorVertex = /* glsl */ `
attribute vec2 aOff;
attribute float aBank;
varying vec2 vUv;
varying vec2 vOff;
varying float vBank;

void main() {
  vUv = uv;
  vOff = aOff;
  vBank = aBank;
  vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

export const phosphorFragment = /* glsl */ `
precision highp float;

uniform sampler2D uAtlas;
uniform vec2 uAtlasSize;
uniform vec2 uBeam;
uniform float uBeamAmt;
uniform vec2 uAccess;
uniform float uAccessBank;
uniform float uAccessAmt;
uniform float uDim;
uniform float uFailure;

varying vec2 vUv;
varying vec2 vOff;
varying float vBank;

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);

  if (r > 0.975) discard;

  if (r > 0.80) {
    float brush = 0.55 + 0.45 * sin(p.y * 70.0 + p.x * 9.0);
    vec3 metal = vec3(0.045, 0.048, 0.046) + brush * 0.018;
    float lip = smoothstep(0.035, 0.0, abs(r - 0.815));
    metal += lip * vec3(0.16, 0.15, 0.12);
    float rim = smoothstep(0.80, 0.86, r) * smoothstep(0.97, 0.90, r);
    metal += rim * vec3(0.05, 0.05, 0.045);
    float spec = pow(max(0.0, 1.0 - length(p - vec2(-0.55, 0.55)) * 1.4), 6.0);
    metal += spec * 0.18;
    gl_FragColor = vec4(metal, 1.0);
    return;
  }

  vec2 g = p / 0.80 * 0.5 + 0.5;
  vec2 cell = g * 32.0;
  vec2 ip = clamp(floor(cell), vec2(0.0), vec2(31.0));
  vec2 f = cell - floor(cell);
  vec2 sampleAt = (vOff + ip + 0.5) / uAtlasSize;
  vec4 tex = texture2D(uAtlas, sampleAt);
  float bit = tex.r;
  float heat = tex.g;
  float disturb = tex.b;

  vec2 c = vec2(0.28, 0.50);
  vec2 d = f - c;
  float dotCore = exp(-dot(d, d) * 90.0);
  float dash = 0.0;
  if (bit > 0.5) {
    float along = clamp(d.x, -0.02, 0.58);
    vec2 pd = vec2(d.x - along, d.y * 2.1);
    dash = exp(-dot(pd, pd) * 28.0);
  }
  float shape = max(dotCore, dash);
  float halo = exp(-dot((f - vec2(0.45, 0.50)), (f - vec2(0.45, 0.50))) * 6.5);

  float energy = (0.55 + heat * 1.05) * uDim;
  float glow = shape * 1.2 + halo * 0.16;
  vec3 phosphor = vec3(0.55, 1.05, 0.42) * glow * energy;

  float beamHere = 1.0 - clamp(length(ip - uBeam), 0.0, 1.0);
  phosphor += vec3(0.8, 1.2, 0.6) * beamHere * uBeamAmt * halo;

  float accessHere = 1.0 - clamp(length(ip - uAccess), 0.0, 1.0);
  float bankOk = step(abs(vBank - uAccessBank), 0.25);
  phosphor += vec3(0.85, 1.15, 0.6) * accessHere * uAccessAmt * bankOk * halo;

  phosphor += vec3(1.1, 0.38, 0.1) * disturb * halo * (0.45 + 0.55 * uFailure);

  float vig = smoothstep(0.78, 0.2, r);
  vec3 col = vec3(0.01, 0.025, 0.012) + phosphor * (0.45 + 0.55 * vig);

  float spec = smoothstep(0.22, 0.0, length(p - vec2(-0.32, 0.34)));
  col += spec * vec3(0.55, 0.7, 0.5) * 0.22;

  gl_FragColor = vec4(col, 1.0);
}
`;
