import fragmentSource from './pergola-scene.frag?raw';
import { camera, pergolaGeometry, roofHeight, roofPitch, roofTop, sceneWidth, sceneHeight } from './pergola-geometry.mjs';

const maxParts = 48;
const vertexSource = `#version 300 es
void main() {
  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

function makeParts(geometry, hasRoof) {
  const { span, depth, back, front, roof, posts, bays, bayWidth } = geometry;
  const centers = new Float32Array(maxParts * 4);
  const halves = new Float32Array(maxParts * 4);
  let count = 0;
  // Part kinds select painted steel, fasteners, or end caps. A negative kind follows the roof pitch.
  const part = (x, y, z, width, height, length, kind = 1, bevel = 0.003) => {
    centers.set([x, y, z, kind], count * 4);
    halves.set([width / 2, height / 2, length / 2, bevel], count * 4);
    count++;
  };

  for (const [x, z] of posts) {
    const top = roofHeight(z) - 0.165;
    part(x, 0.017 + top / 2, z, 0.112, top, 0.112, 1, 0.004);
    part(x, 0.009, z, 0.193, 0.018, 0.193);
    for (const offset of [-0.071, 0.071]) {
      part(x + offset, 0.024, z + offset, 0.022, 0.014, 0.022, 2, 0.003);
    }
    const outward = Math.sign(z);
    const plateZ = z + outward * 0.061;
    part(x, top + 0.006, plateZ, 0.105, 0.139, 0.012, 1, 0.0025);
    for (const offset of [-0.038, 0.038]) {
      part(x, top + offset, plateZ + outward * 0.01, 0.024, 0.024, 0.012, 2);
    }
  }

  for (const z of [back, front]) {
    part(0, roofHeight(z) - 0.086, z, span + 0.127, 0.174, 0.117, 1, 0.0045);
  }

  for (let bay = 0; bay <= bays; bay++) {
    const outer = bay === 0 || bay === bays;
    part(roof.left + bay * bayWidth, 2.605, 0, outer ? 0.084 : 0.061, 0.10, depth + 0.18, -1, 0.003);
  }

  if (hasRoof) {
    const coverWidth = roof.right - roof.left + 0.084;
    for (const z of [roof.back, roof.front]) {
      part(0, roofTop(0) + 0.015, z, coverWidth, 0.040, 0.031, -3, 0.0025);
    }
  }

  return { centers, halves, count };
}

function compile(gl, kind, source) {
  const shader = gl.createShader(kind);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const details = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(details || 'Unable to compile the pergola shader');
  }
  return shader;
}

export function createPergolaScene(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const vertex = compile(gl, gl.VERTEX_SHADER, vertexSource);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentSource.replace('MAX_PARTS', String(maxParts)));
  const program = gl.createProgram();
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const details = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(details || 'Unable to link the pergola scene');
  }

  const uniforms = Object.fromEntries([
    'resolution', 'eye', 'right', 'up', 'forward', 'focal', 'pitch', 'coverHeight',
    'cover', 'roofed', 'coat', 'centers', 'halves', 'count',
  ].map(name => [name, gl.getUniformLocation(program, name)]));
  const sinYaw = Math.sin(camera.yaw);
  const cosYaw = Math.cos(camera.yaw);
  const sinPitch = Math.sin(camera.pitch);
  const cosPitch = Math.cos(camera.pitch);
  gl.useProgram(program);
  gl.uniform3f(uniforms.eye, camera.distance * sinYaw, camera.elevation, camera.distance * cosYaw);
  gl.uniform3f(uniforms.right, cosYaw, 0, -sinYaw);
  gl.uniform3f(uniforms.up, -sinYaw * sinPitch, cosPitch, -cosYaw * sinPitch);
  gl.uniform3f(uniforms.forward, -sinYaw * cosPitch, -sinPitch, -cosYaw * cosPitch);
  gl.uniform1f(uniforms.focal, camera.focal / sceneHeight);
  gl.uniform1f(uniforms.pitch, roofPitch);
  gl.uniform1f(uniforms.coverHeight, roofTop(0) + 0.027);

  return ({ size, color, hasRoof }) => {
    if (gl.isContextLost()) return false;
    const geometry = pergolaGeometry(size);
    const { centers, halves, count } = makeParts(geometry, hasRoof);
    const { left, right, back, front } = geometry.roof;
    const [red, green, blue] = color.slice(1).match(/../g).map(channel => Number.parseInt(channel, 16) / 255);
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.75);
    const displayWidth = canvas.parentElement.clientWidth;
    const width = Math.min(sceneWidth, Math.max(660, Math.round(displayWidth * Math.max(pixelRatio, 1.65))));
    const height = Math.round(width * sceneHeight / sceneWidth);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.uniform2f(uniforms.resolution, width, height);
    gl.uniform4f(uniforms.cover, left - 0.042, right + 0.042, back, front);
    gl.uniform1i(uniforms.roofed, hasRoof);
    gl.uniform3f(uniforms.coat, red, green, blue);
    gl.uniform4fv(uniforms.centers, centers);
    gl.uniform4fv(uniforms.halves, halves);
    gl.uniform1i(uniforms.count, count);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  };
}
