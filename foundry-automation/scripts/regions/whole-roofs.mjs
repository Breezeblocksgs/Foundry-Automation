/**
 * From below, core shows a roof only up to a depth that grows with the distance to it, cut by whatever blocks the
 * sight line. The cut slides while the token moves. Here a roof is shown whole as soon as core shows any part of it.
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
      const paths = surface.region.polygonTree.clipperPaths;
      if (paths.some(path => !seen.intersectClipper(path).isEmpty)) clipper.AddPaths(paths, PolyType.ptSubject, true);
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
