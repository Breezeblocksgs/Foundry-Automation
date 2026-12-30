/**
 * From below, core shows a roof only up to a depth that grows with the distance to it, cut by whatever blocks the
 * sight line. The cut slides while the token moves. Here, once core shows any part of a roof, all of it is shown except
 * what other walls hide, so the shadow of a building also cuts the roofs behind it.
 */
export function wrapCompute(compute) {
  return function (polygon, options) {
    const seen = compute.call(this, polygon, options);
    if (!seen || polygon.config.type !== "sight") return seen; // lights keep their real reach
    const { level, scene } = polygon;
    const occluded = scene.isView ? canvas.masks.occlusion.occludedSurfaces : null;
    const { Clipper, PolyTree, PolyType, ClipType, PolyFillType } = ClipperLib;
    const clipper = new Clipper();
    clipper.AddPaths(seen.clipperPaths, PolyType.ptSubject, true);
    for (const surface of scene.getSurfaces({ type: "sight", level: level.id, exposure: true })) {
      // The same surfaces core skips: floors at or below the token's level, endless ones, and the roof over the token.
      if (surface.elevation <= level.elevation.base || surface.elevation === Infinity || occluded?.has(surface)) continue;
      const tree = surface.region.polygonTree;
      if (!tree.clipperPaths.some(path => !seen.intersectClipper(path).isEmpty)) continue;
      const visible = tree.intersectPolygon(sightPastWalls(polygon, tree));
      clipper.AddPaths(visible.clipperPaths, PolyType.ptSubject, true);
    }
    const whole = new PolyTree();
    clipper.Execute(ClipType.ctUnion, whole, PolyFillType.pftNonZero, PolyFillType.pftNonZero);
    let result = foundry.data.PolygonTree.fromClipperPolyTree(whole);
    // Where a surface is opened, the roof image is gone: showing the area would reveal the rooms behind the walls.
    if (occluded?.size) {
      clipper.Clear();
      clipper.AddPaths(result.clipperPaths, PolyType.ptSubject, true);
      for (const surface of occluded) clipper.AddPaths(surface.region.polygonTree.clipperPaths, PolyType.ptClip, true);
      const closed = new PolyTree();
      clipper.Execute(ClipType.ctDifference, closed, PolyFillType.pftNonZero, PolyFillType.pftNonZero);
      result = foundry.data.PolygonTree.fromClipperPolyTree(closed);
    }
    // A limited field of view still limits the roofs.
    for (const shape of polygon.config.boundaryShapes) {
      result = result.intersectPolygon(shape instanceof PIXI.Polygon ? shape : shape.toPolygon());
    }
    return result.isEmpty ? null : result;
  };
}

/** The same sight line, ignoring the walls of the building under this roof: they would hide their own roof. */
function sightPastWalls(polygon, tree) {
  const { Clipper, ClipperOffset, JoinType, EndType } = ClipperLib;
  const scale = CONST.CLIPPER_SCALING_FACTOR;
  // Walls and regions are drawn by hand, so a wall up to a quarter of a grid space outside the roof still belongs to it.
  const offset = new ClipperOffset();
  const area = [];
  offset.AddPaths(tree.clipperPaths, JoinType.jtSquare, EndType.etClosedPolygon);
  offset.Execute(area, polygon.scene.grid.size / 4 * scale);
  const isNear = ({ x, y }) => {
    const point = { X: Math.round(x * scale), Y: Math.round(y * scale) };
    return area.some(path => Clipper.PointInPolygon(point, path) !== 0);
  };
  const sight = new polygon.constructor();
  sight.initialize(polygon.origin, { ...polygon.config, boundaryShapes: [...polygon.config.boundaryShapes] });
  const include = sight._testEdgeInclusion;
  // shortcut: a wall reaching past the roof counts as another building's; split it at the roof edge if it hides the roof.
  sight._testEdgeInclusion = function (edge, types) {
    return include.call(this, edge, types) && !(edge.type === "wall" && isNear(edge.a) && isNear(edge.b));
  };
  return sight.compute();
}

/**
 * Core adds roofs seen from below only to the explored layer, so they get the dark tint of explored fog. Here they
 * also count as current sight. Only while this mask renders: the saved fog must not keep what is under the roof.
 */
export function wrapMaskRender(render) {
  return function (renderer) {
    const vision = this.vision;
    if (!vision) return render.call(this, renderer);
    const roofs = [vision.light.surfaceExposure, vision.light.mask.surfaceExposure, vision.sight.surfaceExposure];
    for (const roof of roofs) roof.renderable = true;
    try {
      return render.call(this, renderer);
    } finally {
      for (const roof of roofs) roof.renderable = false;
    }
  };
}

export function registerWholeRoofs() {
  const generator = foundry.canvas.geometry.ElevatedSurfaceExposureGenerator;
  generator.compute = wrapCompute(generator.compute);
  const mask = foundry.canvas.layers.CanvasVisionMask.prototype;
  mask.render = wrapMaskRender(mask.render);
}
