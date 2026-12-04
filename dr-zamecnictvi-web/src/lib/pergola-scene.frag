#version 300 es
precision highp float;

const int maxParts = MAX_PARTS;
const vec3 sunlight = vec3(-0.73, 1.0, -0.26);

uniform vec2 resolution;
uniform vec2 imageCenter;
uniform vec3 eye;
uniform vec3 right;
uniform vec3 forward;
uniform float focal;
uniform float pitch;
uniform float coverHeight;
uniform vec4 cover;
uniform bool roofed;
uniform vec3 coat;
uniform vec4 centers[maxParts];
uniform vec4 halves[maxParts];
uniform int count;

out vec4 pixel;

vec3 roofSpace(vec3 p) {
  return vec3(p.x, p.y - p.z * pitch, p.z);
}

vec3 toLinear(vec3 rgb) {
  return mix(rgb / 12.92, pow((rgb + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), rgb));
}

vec3 toSrgb(vec3 rgb) {
  rgb = max(rgb, 0.0);
  return mix(rgb * 12.92, 1.055 * pow(rgb, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.00313), rgb));
}

vec3 safeInverse(vec3 d) {
  return mix(vec3(-1.0), vec3(1.0), step(vec3(0.0), d)) / max(abs(d), vec3(0.00001));
}

vec2 boxInterval(vec3 offset, vec3 inverseDirection, vec3 halfSize) {
  vec3 center = -offset * inverseDirection;
  vec3 extent = halfSize * abs(inverseDirection);
  vec3 entry = center - extent;
  vec3 exit = center + extent;
  return vec2(max(max(entry.x, entry.y), entry.z), min(min(exit.x, exit.y), exit.z));
}

float coverDistance(vec2 position) {
  vec2 margin = max(cover.xz - position, position - cover.yw);
  return max(margin.x, margin.y);
}

// Project the box along the sun direction. The silhouette is a rectangle swept
// along the light vector, with soft edges that widen with distance from the part.
float shadowEdge(vec3 p, vec3 sun, vec3 extent) {
  vec2 slope = sun.xz / sun.y;
  vec2 plane = p.xz - p.y * slope;
  vec2 sweep = abs(slope) * extent.y;
  vec2 bounds = abs(plane) - extent.xz - sweep;
  vec2 perpendicular = normalize(vec2(-slope.y, slope.x));
  float diagonal = abs(dot(plane, perpendicular)) - dot(abs(perpendicular), extent.xz);
  return max(max(bounds.x, bounds.y), diagonal);
}

float frameShadow(vec3 point, int receiver) {
  float shade = 0.0;
  vec3 slopedPoint = roofSpace(point);
  vec3 slopedSun = roofSpace(sunlight);
  for (int i = 0; i < maxParts; i++) {
    if (i == count) break;
    if (i == receiver) continue;

    vec4 part = centers[i];
    vec3 extent = halves[i].xyz;
    vec3 p = (part.w < 0.0 ? slopedPoint : point) - part.xyz;
    if (p.y > extent.y - 0.001) continue;

    // Clip the projected silhouette to the portion of the part above the receiver.
    float lower = max(p.y + 0.001, -extent.y);
    float middle = (lower + extent.y) * 0.5;
    p.y -= middle;
    extent.y -= middle;
    float penumbra = 0.008 + max(0.0, -p.y) * 0.039;
    float edge = shadowEdge(p, part.w < 0.0 ? slopedSun : sunlight, extent);
    shade = max(shade, 1.0 - smoothstep(-penumbra, penumbra, edge));
  }
  return shade;
}

float coverShadow(vec3 point) {
  if (!roofed) return 0.0;
  vec3 p = roofSpace(point);
  float distance = (coverHeight - p.y) / (sunlight.y - sunlight.z * pitch);
  if (distance <= 0.0) return 0.0;
  float edge = 0.007 + distance * 0.030;
  return 1.0 - smoothstep(-edge, edge, coverDistance(point.xz + sunlight.xz * distance));
}

vec3 environment(vec3 direction) {
  float sky = smoothstep(-0.20, 0.65, direction.y);
  float ground = 1.0 - smoothstep(-0.72, -0.08, direction.y);
  vec3 light = mix(vec3(0.12, 0.16, 0.08), vec3(0.83, 0.86, 0.89), sky);
  light = mix(light, vec3(0.40, 0.34, 0.27), ground);

  float facade = smoothstep(0.55, 0.97, dot(direction, normalize(vec3(0.85, 0.12, -0.35))));
  light += vec3(0.57, 0.44, 0.30) * facade;
  return light;
}

vec3 bevelNormal(vec3 p, vec4 extent) {
  vec3 rounded = p - clamp(p, extent.w - extent.xyz, extent.xyz - extent.w);
  return normalize(rounded);
}

vec3 steel(vec3 point, vec3 direction, int index) {
  vec4 part = centers[index];
  vec4 extent = halves[index];
  bool sloped = part.w < 0.0;
  vec3 local = (sloped ? roofSpace(point) : point) - part.xyz;
  vec3 n = bevelNormal(local, extent);
  if (sloped) n = normalize(vec3(n.x, n.y, n.z - n.y * pitch));

  float kind = abs(part.w);
  float metal = kind == 2.0 ? 0.70 : 0.08;
  vec3 base = kind == 2.0 ? vec3(0.34, 0.35, 0.35) : toLinear(coat) * (kind == 3.0 ? 0.81 : 1.0);
  float noise = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;

  vec3 sun = normalize(sunlight);
  float facing = max(dot(n, sun), 0.0);
  float shade = facing > 0.0 ? frameShadow(point + n * 0.004, index) : 1.0;
  float direct = facing * (1.0 - shade) * (1.0 - coverShadow(point) * 0.36);

  float sky = 0.5 + n.y * 0.5;
  float facade = 0.5 + 0.5 * n.x;
  float bounce = mix(0.29, 0.58, facade);
  float nearSlab = 1.0 - smoothstep(0.0, 0.55, point.y);
  float ambient = mix(bounce, 0.84, max(n.y, 0.0)) * (1.0 - nearSlab * 0.21);
  float gardenLight = smoothstep(-cover.w, cover.w, point.z);
  ambient *= mix(0.88, 1.09, gardenLight);
  ambient *= 1.0 - 0.13 * float(roofed) * smoothstep(1.6, 2.5, point.y) * (1.0 - sky);

  vec3 reflection = reflect(direction, n);
  float fresnel = 0.034 + 0.19 * pow(1.0 - max(dot(n, -direction), 0.0), 5.0);
  float sheen = pow(max(dot(reflection, sun), 0.0), 23.0) * (1.0 - shade);
  vec3 lacquer = vec3(0.96, 0.97, 0.99) * ambient + vec3(1.10, 0.87, 0.58) * direct;
  vec3 paintedFace = abs(local) / extent.xyz;
  vec3 onEdge = smoothstep(extent.xyz - extent.w * 2.0, extent.xyz, abs(local));
  float bevel = max(onEdge.x * onEdge.y, max(onEdge.x * onEdge.z, onEdge.y * onEdge.z));
  float glint = bevel * (0.30 + 0.70 * max(dot(n, normalize(vec3(0.25, 0.85, 0.30))), 0.0));
  float joint = smoothstep(0.955, 0.994, paintedFace.y) * (1.0 - max(n.y, 0.0));
  lacquer *= 1.0 - 0.09 * joint * float(!sloped && extent.y > 0.8);
  vec3 specular = environment(reflection) * mix(vec3(fresnel), base * 0.55, metal);
  specular += vec3(1.0, 0.88, 0.71) * (sheen * (0.12 + metal * 0.12) + glint * 0.019);
  return clamp(toSrgb(base * lacquer * (1.0 - metal * 0.72) + specular) + noise * 0.009, 0.0, 1.0);
}

vec4 tileShadow(vec3 point, vec2 uv) {
  // Register the ground matte with the patio in the background photograph.
  float garden = max(0.447, 0.584 - uv.x * 0.28);
  float terrace = smoothstep(garden, garden + 0.010, uv.y);
  terrace *= 1.0 - smoothstep(0.879, 0.966, uv.x - max(uv.y - 0.51, 0.0) * 0.66);
  if (terrace <= 0.0) return vec4(0.0);

  vec2 low = cover.xz - vec2(0.14);
  vec2 high = cover.yw + sunlight.xz * -3.2 + vec2(0.25);
  if (any(lessThan(point.xz, low)) || any(greaterThan(point.xz, high))) return vec4(0.0);
  float shade = frameShadow(point, -1) * 0.245;
  float glazing = coverShadow(point) * 0.125;
  vec2 corners = vec2(cover.y - 0.108, cover.w - 0.09);
  vec2 offset = max(abs(abs(point.xz) - corners) - vec2(0.052), 0.0);
  float contact = exp(-dot(offset, offset) * 183.0) * 0.42;
  float shadow = 1.0 - (1.0 - shade) * (1.0 - glazing) * (1.0 - contact);
  return vec4(vec3(0.140, 0.151, 0.145), shadow * terrace);
}

vec4 polycarbonate(vec3 point, vec3 direction) {
  vec3 n = normalize(vec3(0.0, 1.0, -pitch));
  n = dot(direction, n) < 0.0 ? n : -n;
  float angle = abs(dot(direction, n));
  float fresnel = pow(1.0 - angle, 4.0);
  vec3 reflected = environment(reflect(direction, n));
  vec3 scatter = mix(vec3(0.44, 0.48, 0.43), reflected, 0.33 + 0.27 * fresnel);

  // The channels run down the slope. Fade their contrast as they become subpixel.
  float channels = (point.x - cover.x) / 0.035;
  float phase = abs(fract(channels) - 0.5);
  float footprint = max(fwidth(channels), 0.001);
  float rib = (1.0 - smoothstep(0.025, 0.17 + footprint * 0.23, phase)) * (1.0 - smoothstep(0.32, 1.25, footprint));
  float farEdge = min(point.z - cover.z, cover.w - point.z);
  float edge = 1.0 - smoothstep(0.0, 0.032, farEdge);
  float refraction = smoothstep(-cover.w, cover.w, point.z);
  scatter *= mix(1.12, 0.88, refraction);
  scatter += vec3(0.11, 0.12, 0.14) * rib + vec3(0.15, 0.14, 0.11) * edge;

  return vec4(toSrgb(scatter), 0.20 + 0.28 * fresnel + 0.12 * rib + 0.17 * edge);
}

vec4 over(vec4 layer, vec4 below) {
  return layer + below * (1.0 - layer.a);
}

void main() {
  vec2 uv = vec2(gl_FragCoord.x / resolution.x, 1.0 - gl_FragCoord.y / resolution.y);
  vec2 view = vec2((uv.x - imageCenter.x) * resolution.x / resolution.y, imageCenter.y - uv.y) / focal;
  vec3 direction = normalize(forward + view.x * right + vec3(0.0, view.y, 0.0));

  vec3 slopedEye = roofSpace(eye);
  vec3 slopedDirection = roofSpace(direction);
  float coverHit = (coverHeight - slopedEye.y) * safeInverse(slopedDirection).y;
  vec3 coverPoint = eye + coverHit * direction;

  vec3 inverse = safeInverse(direction);
  float groundHit = -eye.y * inverse.y;
  float hit = groundHit > 0.0 ? groundHit : 1e5;
  int index = -1;

  vec3 bounds = vec3(cover.y + 0.08, 1.48, cover.w + 0.08);
  vec2 frame = boxInterval(eye - vec3(0.0, bounds.y, 0.0), inverse, bounds);
  if (frame.x < frame.y && frame.y > 0.0) {
    vec3 slopedInverse = safeInverse(slopedDirection);
    for (int i = 0; i < maxParts; i++) {
      if (i == count) break;
      vec4 part = centers[i];
      bool sloped = part.w < 0.0;
      vec3 offset = (sloped ? slopedEye : eye) - part.xyz;
      vec2 interval = boxInterval(offset, sloped ? slopedInverse : inverse, halves[i].xyz);
      if (interval.x < hit && interval.x > 0.0 && interval.y >= interval.x) {
        hit = interval.x;
        index = i;
      }
    }
  }

  vec4 acrylic = polycarbonate(coverPoint, direction);
  vec4 under = vec4(0.0);
  if (index >= 0) {
    under = vec4(steel(eye + hit * direction, direction, index), 1.0);
  } else if (groundHit > 0.0) {
    under = tileShadow(eye + groundHit * direction, uv);
    under.rgb *= under.a;
  }

  if (roofed && coverHit > 0.0 && coverHit < hit && coverDistance(coverPoint.xz) < 0.0) {
    acrylic.rgb *= acrylic.a;
    under = over(acrylic, under);
  }
  pixel = under;
}
