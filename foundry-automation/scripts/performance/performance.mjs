/** Skips canvas work whose result cannot have changed. Nothing here alters what is drawn. */

const TEXTURE_TTL = 3 * 60 * 1000;
const MAX_POLYGONS = 500;
const POLYGON_KEYS = new Set(["type", "level", "boundingBox"]);

const sameList = (a, b) => a.length === b.length && a.every((value, i) => value === b[i]);

/** A light or vision mesh is triangulated again only when its outline really changed. */
export function wrapUpdateGeometry(updateGeometry) {
  const drawn = new WeakMap();
  return function () {
    const { shape } = this;
    // Only sweep polygons keep their outline in `points`; circles and the like take the core path.
    if (!shape?.points || !shape.config || !shape.origin) return updateGeometry.call(this);
    const key = [shape.origin.x, shape.origin.y, shape.config.radius, !!this._flags?.renderSoftEdges,
      this.constructor.EDGE_OFFSET, canvas.scene._source.grid.size];
    const last = drawn.get(this);
    if (last && this._geometry && last.geometry === this._geometry
      && sameList(last.key, key) && sameList(last.points, shape.points)) return;
    drawn.delete(this);
    updateGeometry.call(this);
    drawn.set(this, { key, points: [...shape.points], geometry: this._geometry });
  };
}

/** Reuses the small wall sweep every token repeats on each vision refresh, until a wall changes. */
export function createPolygonCache() {
  let levels = new WeakMap(); // by object, not id: a cloned scene repeats the ids with other walls
  const clear = () => { levels = new WeakMap(); };
  return {
    wrapCreate(create, owner) {
      return function (origin, config = {}) {
        const box = config.boundingBox;
        const cacheable = this === owner && config.type === "move" && box && config.level
          && Object.keys(config).every(key => POLYGON_KEYS.has(key));
        if (!cacheable) return create.call(this, origin, config);
        if (!levels.has(config.level)) levels.set(config.level, new Map());
        const cache = levels.get(config.level);
        const key = [origin.x, origin.y, origin.elevation, box.x, box.y, box.width, box.height].join();
        let polygon = cache.get(key);
        if (!polygon) {
          polygon = create.call(this, origin, config);
          if (cache.size >= MAX_POLYGONS) cache.clear(); // a moving token adds one entry per frame
          cache.set(key, polygon);
        }
        return polygon;
      };
    },
    wrapEdgeChange(change) {
      return function (...args) {
        clear();
        return change.apply(this, args);
      };
    }
  };
}

const visibleState = token => [token.visible, token.renderable, token.mesh?.visible, token.detectionFilter];

/**
 * Each vision refresh re-tests every token and then runs every module's refreshToken listeners.
 * When only the visibility was tested and it came out the same, the listeners have nothing to react to.
 */
export function createRefreshFilter() {
  let pending = null;
  return {
    wrapApply(applyRenderFlags) {
      return function () {
        const flags = this.renderFlags;
        if (flags.size !== 1 || !flags.has("refreshVisibility")) return applyRenderFlags.call(this);
        const outer = pending;
        pending = { token: this, state: visibleState(this) };
        try {
          return applyRenderFlags.call(this);
        } finally {
          pending = outer;
        }
      };
    },
    wrapCallAll(callAll) {
      return function (hook, ...args) {
        if (pending && hook === "refreshToken" && args[0] === pending.token
          && sameList(pending.state, visibleState(pending.token))) return;
        return callAll.call(this, hook, ...args);
      };
    }
  };
}

/** Replaces a method on the prototype that owns it, so every subclass gets it. */
function patch(target, name, wrap) {
  while (target && !Object.hasOwn(target, name)) target = Object.getPrototypeOf(target);
  if (target) target[name] = wrap(target[name]);
}

export function registerPerformance() {
  const { geometry, sources, TextureLoader } = foundry.canvas;

  for (const source of [sources.PointLightSource, sources.PointVisionSource]) {
    patch(source.prototype, "_updateGeometry", wrapUpdateGeometry);
  }

  const polygons = createPolygonCache();
  const sweep = geometry.ClockwiseSweepPolygon;
  sweep.create = polygons.wrapCreate(sweep.create, sweep);
  for (const name of ["set", "delete", "clear"]) {
    patch(geometry.edges.CanvasEdges.prototype, name, polygons.wrapEdgeChange);
  }

  const refresh = createRefreshFilter();
  patch(foundry.canvas.placeables.Token.prototype, "applyRenderFlags", refresh.wrapApply);
  Hooks.callAll = refresh.wrapCallAll(Hooks.callAll);

  // Core keeps the maps of scenes you left for 15 minutes, which is what fills the graphics memory.
  TextureLoader.CACHE_TTL = Math.min(TextureLoader.CACHE_TTL, TEXTURE_TTL);
}
