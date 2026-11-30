export const camera = { yaw: 0.55, distance: 9.8, elevation: 1.74, pitch: 0.071, focal: 1030 };
export const sceneWidth = 1080;
export const sceneHeight = 720;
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
