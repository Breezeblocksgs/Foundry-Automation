/**
 * Core traces sight in 3D, so a token beside a hole in the floor sees almost nothing through it. Here, for a token
 * looking down, a floor with holes drawn in its region hides only what is directly under its solid part.
 * Looking up stays as in core.
 */
export function wrapSurfaceCollision(testSurfaceCollision) {
  return function (origin, destination, options = {}) {
    const hit = testSurfaceCollision.call(this, origin, destination, options);
    const { type, mode, level, tMin = 0, tMax = 1 } = options;
    const drop = origin.elevation - destination.elevation;
    if (hit !== true || type !== "sight" || mode !== "any" || !(drop > 0)) return hit;
    const crossed = [...this.getSurfaces({ type, level: level?.id })].filter(({ elevation, region }) => {
      const t = (origin.elevation - elevation) / drop;
      if (t < tMin || t > tMax) return false;
      return region.polygonTree.testPoint({
        x: origin.x + (destination.x - origin.x) * t,
        y: origin.y + (destination.y - origin.y) * t
      });
    });
    // Nothing found means core counts something this does not: keep its answer.
    if (!crossed.length) return hit;
    return crossed.some(({ region }) => !region.shapes.some(shape => shape.hole) || region.polygonTree.testPoint(destination));
  };
}

export function registerFloorHoles() {
  const scene = foundry.documents.Scene.prototype;
  scene.testSurfaceCollision = wrapSurfaceCollision(scene.testSurfaceCollision);
}
