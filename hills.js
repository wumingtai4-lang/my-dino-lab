// Course coordinates use artwork pixels, with height measured upwards.
const HillTrail = (() => {
  const points = [
    [0, 0], [72, 0], [216, 26], [360, 0],     // Broad hill for a slope jump.
    [408, 0], [508, 22], [534, 22], [558, 4], // Rounded lip above a lower trail.
    [632, 0], [672, 0], [756, 11], [860, 0], [896, 0]
  ];
  const length = points[points.length - 1][0];
  const maxHeight = Math.max(...points.map(point => point[1]));
  const flagPosition = 152;

  function sample(distance) {
    const x = Math.max(0, distance) % length;
    let i = 1;
    while (points[i][0] < x) i++;
    const [left, low] = points[i - 1];
    const [right, high] = points[i];
    const width = right - left;
    const angle = Math.PI * (x - left) / width;
    // A half cosine meets the adjoining flat with zero grade at both ends.
    const rise = high - low;
    return {
      height: low + rise * (1 - Math.cos(angle)) / 2,
      grade: rise * Math.PI * Math.sin(angle) / (2 * width)
    };
  }

  // Drawing uses the same profile, rasterised once for the repeating pixel art.
  const heights = Uint8Array.from({length}, (_, x) => Math.round(sample(x).height));
  function pixelHeight(integerX) {
    return heights[Math.max(0, integerX) % length];
  }
  return {sample, pixelHeight, length, maxHeight, flagPosition};
})();
