export const sceneWidth = 1080;
export const sceneHeight = 720;

// The patio joints converge near (862, 236), and the façade has upright verticals.
const center = [540, 236];
const focal = 850;
const yaw = Math.atan((862 - center[0]) / focal);
const sinYaw = Math.sin(yaw);
const cosYaw = Math.cos(yaw);
const distance = 8.8;
export const camera = {
  center,
  focal,
  eye: [distance * sinYaw, 1.64, distance * cosYaw],
  right: [cosYaw, 0, -sinYaw],
  forward: [-sinYaw, 0, -cosYaw],
};

export function project([x, y, z]) {
  const relativeX = x - camera.eye[0];
  const relativeZ = z - camera.eye[2];
  const depth = relativeX * camera.forward[0] + relativeZ * camera.forward[2];
  const side = relativeX * camera.right[0] + relativeZ * camera.right[2];
  const scale = camera.focal / depth;
  return [camera.center[0] + side * scale, camera.center[1] - (y - camera.eye[1]) * scale, depth];
}

export const roofPitch = 0.045;
export const roofHeight = z => 2.58 + z * roofPitch;
export const roofTop = z => roofHeight(z) + 0.075;

export function pergolaGeometry(size) {
  const [span, depth] = size.split('x').map(value => Number(value) / 1000);
  const left = -span / 2;
  const right = span / 2;
  const back = -depth / 2;
  const front = depth / 2;
  const roof = { left: left - 0.066, right: right + 0.066, back: back - 0.09, front: front + 0.09 };
  const posts = [[left, back], [right, back], [left, front], [right, front]];
  const bays = Math.ceil(span / 0.81);
  return { span, depth, back, front, roof, posts, bays, bayWidth: (roof.right - roof.left) / bays };
}
