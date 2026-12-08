/* Concept animation for the MaskWM publication entry, variant B (more interaction).
   A drawn illustration in the spirit of the paper's real-world cube scenes,
   not experimental results: a leaning tower of toy cubes falls onto a second
   stack. Each cube is covered by its segment mask, the motion of every cube is
   drawn ahead of time, and then the scene plays out along those paths.

   The motion comes from a small rigid-body simulation that is run once when
   the page loads, so "the future" at any moment is a lookup. */
(function () {
  'use strict';

  var canvas = document.querySelector('canvas[data-teaser="maskwm-b"]');
  if (!canvas || !canvas.getContext) { return; }
  var ctx = canvas.getContext('2d');

  // World units: 160 x 90 (16:9).
  var W = 160, H = 90;
  var SIDE = 10;                    // cube edge
  var HALF = SIDE / 2;
  var DEPTH = { x: 3, y: -3 };      // the cube's receding edges (oblique view)
  var TABLE_Y = 70;                 // height of the table top
  var REST_Y = TABLE_Y - HALF;      // center height of a cube standing on the table
  var ZOOM = 1.2, FOCUS = { x: 85, y: 58 };    // the cubes are drawn enlarged about this point

  // ---- Timeline (seconds) ----
  var T_MASK = 1.5;                 // segment masks fade in
  var T_PRED = 3.0;                 // predicted paths start to draw
  var T_DRAWN = 4.2;                // ... and are complete
  var T_PLAY = 4.4;                 // the tower starts to fall
  var T_RESET = 8.0;                // cross-fade back to the start
  var LOOP = 8.6;
  var SCENE_START = 0.25;           // skip the slowest part of the tip
  var SCENE_END = SCENE_START + (T_RESET - T_PLAY);

  var CUBES = [
    { color: '#f6b888', deep: '#e8590c', x: 58,   level: 0 },   // leaning tower, bottom to top
    { color: '#93bdea', deep: '#1971c2', x: 61,   level: 1 },
    { color: '#b7d98c', deep: '#5c940d', x: 65.5, level: 2 },
    { color: '#f5dc86', deep: '#e0a100', x: 70,   level: 3 },
    { color: '#8fd3de', deep: '#1098ad', x: 92,   level: 0 },   // second stack, bottom to top
    { color: '#f0a3a3', deep: '#e03131', x: 92.5, level: 1 },
    { color: '#c9b3ea', deep: '#7048e8', x: 92,   level: 2 }
  ];

  // ---- Rigid-body simulation (boxes only; sequential impulses with warm starting) ----
  var SIM_DT = 1 / 120, RECORD_EVERY = 2;     // recorded at 60 frames per second
  var frames = (function simulate() {
    var GRAVITY = 120, FRICTION = 0.5, ITERATIONS = 20;
    var SLOP = 0.1, BIAS = 0.2;

    function box(x, y, hw, hh, fixed) {
      var mass = 4 * hw * hh;
      return {
        x: x, y: y, th: 0, vx: 0, vy: 0, w: 0, hw: hw, hh: hh,
        invM: fixed ? 0 : 1 / mass,
        invI: fixed ? 0 : 12 / (mass * (4 * hw * hw + 4 * hh * hh))
      };
    }

    var bodies = CUBES.map(function (cube) {
      return box(cube.x, REST_Y - cube.level * SIDE, HALF, HALF, false);
    });
    bodies.push(box(W / 2, TABLE_Y + 50, 600, 50, true));           // the table

    function incidentEdge(body, c, s, nx, ny) {
      var lx = -(c * nx + s * ny), ly = -(-s * nx + c * ny);         // normal in the body's frame
      var e;
      if (Math.abs(lx) > Math.abs(ly)) {
        e = lx > 0 ? [[body.hw, -body.hh], [body.hw, body.hh]] : [[-body.hw, body.hh], [-body.hw, -body.hh]];
      } else {
        e = ly > 0 ? [[body.hw, body.hh], [-body.hw, body.hh]] : [[-body.hw, -body.hh], [body.hw, -body.hh]];
      }
      return e.map(function (v) {
        return { x: body.x + c * v[0] - s * v[1], y: body.y + s * v[0] + c * v[1] };
      });
    }

    function clip(points, nx, ny, offset) {
      var out = [];
      var d0 = nx * points[0].x + ny * points[0].y - offset;
      var d1 = nx * points[1].x + ny * points[1].y - offset;
      if (d0 <= 0) { out.push(points[0]); }
      if (d1 <= 0) { out.push(points[1]); }
      if (d0 * d1 < 0) {
        var k = d0 / (d0 - d1);
        out.push({ x: points[0].x + k * (points[1].x - points[0].x), y: points[0].y + k * (points[1].y - points[0].y) });
      }
      return out;
    }

    // Contact points between two boxes; the normal points from A to B.
    function collide(A, B) {
      var ca = Math.cos(A.th), sa = Math.sin(A.th), cb = Math.cos(B.th), sb = Math.sin(B.th);
      var a1x = ca, a1y = sa, a2x = -sa, a2y = ca;
      var b1x = cb, b1y = sb, b2x = -sb, b2y = cb;
      var dx = B.x - A.x, dy = B.y - A.y;
      var dAx = a1x * dx + a1y * dy, dAy = a2x * dx + a2y * dy;
      var dBx = b1x * dx + b1y * dy, dBy = b2x * dx + b2y * dy;
      var c11 = Math.abs(a1x * b1x + a1y * b1y), c12 = Math.abs(a1x * b2x + a1y * b2y);
      var c21 = Math.abs(a2x * b1x + a2y * b1y), c22 = Math.abs(a2x * b2x + a2y * b2y);

      var fAx = Math.abs(dAx) - A.hw - (c11 * B.hw + c12 * B.hh);
      var fAy = Math.abs(dAy) - A.hh - (c21 * B.hw + c22 * B.hh);
      if (fAx > 0 || fAy > 0) { return []; }
      var fBx = Math.abs(dBx) - (c11 * A.hw + c21 * A.hh) - B.hw;
      var fBy = Math.abs(dBy) - (c12 * A.hw + c22 * A.hh) - B.hh;
      if (fBx > 0 || fBy > 0) { return []; }

      // Axis of least penetration, with a bias toward keeping the same axis.
      var axis = 0, sep = fAx;
      var nx = dAx > 0 ? a1x : -a1x, ny = dAx > 0 ? a1y : -a1y;
      if (fAy > 0.95 * sep + 0.01 * A.hh) { axis = 1; sep = fAy; nx = dAy > 0 ? a2x : -a2x; ny = dAy > 0 ? a2y : -a2y; }
      if (fBx > 0.95 * sep + 0.01 * B.hw) { axis = 2; sep = fBx; nx = dBx > 0 ? b1x : -b1x; ny = dBx > 0 ? b1y : -b1y; }
      if (fBy > 0.95 * sep + 0.01 * B.hh) { axis = 3; sep = fBy; nx = dBy > 0 ? b2x : -b2x; ny = dBy > 0 ? b2y : -b2y; }

      var fnx, fny, front, snx, sny, extent, ref, incident;
      if (axis === 0)      { ref = A; fnx = nx;  fny = ny;  front = A.hw; snx = a2x; sny = a2y; extent = A.hh; incident = incidentEdge(B, cb, sb, fnx, fny); }
      else if (axis === 1) { ref = A; fnx = nx;  fny = ny;  front = A.hh; snx = a1x; sny = a1y; extent = A.hw; incident = incidentEdge(B, cb, sb, fnx, fny); }
      else if (axis === 2) { ref = B; fnx = -nx; fny = -ny; front = B.hw; snx = b2x; sny = b2y; extent = B.hh; incident = incidentEdge(A, ca, sa, fnx, fny); }
      else                 { ref = B; fnx = -nx; fny = -ny; front = B.hh; snx = b1x; sny = b1y; extent = B.hw; incident = incidentEdge(A, ca, sa, fnx, fny); }
      front += ref.x * fnx + ref.y * fny;
      var side = ref.x * snx + ref.y * sny;

      var clipped = clip(incident, -snx, -sny, -side + extent);
      if (clipped.length < 2) { return []; }
      clipped = clip(clipped, snx, sny, side + extent);
      if (clipped.length < 2) { return []; }

      var contacts = [];
      clipped.forEach(function (p, i) {
        var s = fnx * p.x + fny * p.y - front;
        if (s <= 0) {
          contacts.push({ x: p.x - s * fnx, y: p.y - s * fny, nx: nx, ny: ny, sep: s, id: axis * 2 + i, pn: 0, pt: 0 });
        }
      });
      return contacts;
    }

    function applyImpulse(A, B, c, px, py) {
      A.vx -= A.invM * px; A.vy -= A.invM * py; A.w -= A.invI * (c.r1x * py - c.r1y * px);
      B.vx += B.invM * px; B.vy += B.invM * py; B.w += B.invI * (c.r2x * py - c.r2y * px);
    }

    var arbiters = {};
    function step() {
      var next = {};
      for (var i = 0; i < bodies.length; i++) {
        for (var j = i + 1; j < bodies.length; j++) {
          if (bodies[i].invM === 0 && bodies[j].invM === 0) { continue; }
          var contacts = collide(bodies[i], bodies[j]);
          if (!contacts.length) { continue; }
          var key = i + ':' + j, old = arbiters[key];
          if (old) {                                       // carry impulses over from the last step
            contacts.forEach(function (c) {
              old.contacts.forEach(function (o) { if (o.id === c.id) { c.pn = o.pn; c.pt = o.pt; } });
            });
          }
          next[key] = { a: bodies[i], b: bodies[j], contacts: contacts };
        }
      }
      arbiters = next;
      var keys = Object.keys(arbiters);

      bodies.forEach(function (b) { if (b.invM) { b.vy += GRAVITY * SIM_DT; } });

      keys.forEach(function (key) {
        var arb = arbiters[key], A = arb.a, B = arb.b;
        arb.contacts.forEach(function (c) {
          c.r1x = c.x - A.x; c.r1y = c.y - A.y; c.r2x = c.x - B.x; c.r2y = c.y - B.y;
          c.tx = c.ny; c.ty = -c.nx;
          var rn1 = c.r1x * c.nx + c.r1y * c.ny, rn2 = c.r2x * c.nx + c.r2y * c.ny;
          var rt1 = c.r1x * c.tx + c.r1y * c.ty, rt2 = c.r2x * c.tx + c.r2y * c.ty;
          var rr1 = c.r1x * c.r1x + c.r1y * c.r1y, rr2 = c.r2x * c.r2x + c.r2y * c.r2y;
          c.massN = 1 / (A.invM + B.invM + A.invI * (rr1 - rn1 * rn1) + B.invI * (rr2 - rn2 * rn2));
          c.massT = 1 / (A.invM + B.invM + A.invI * (rr1 - rt1 * rt1) + B.invI * (rr2 - rt2 * rt2));
          c.bias = -BIAS / SIM_DT * Math.min(0, c.sep + SLOP);
          applyImpulse(A, B, c, c.pn * c.nx + c.pt * c.tx, c.pn * c.ny + c.pt * c.ty);
        });
      });

      for (var it = 0; it < ITERATIONS; it++) {
        keys.forEach(function (key) {
          var arb = arbiters[key], A = arb.a, B = arb.b;
          arb.contacts.forEach(function (c) {
            var dvx = B.vx - B.w * c.r2y - A.vx + A.w * c.r1y;
            var dvy = B.vy + B.w * c.r2x - A.vy - A.w * c.r1x;
            var dPn = c.massN * (-(dvx * c.nx + dvy * c.ny) + c.bias);
            var pn0 = c.pn;
            c.pn = Math.max(pn0 + dPn, 0);
            dPn = c.pn - pn0;
            applyImpulse(A, B, c, dPn * c.nx, dPn * c.ny);

            dvx = B.vx - B.w * c.r2y - A.vx + A.w * c.r1y;
            dvy = B.vy + B.w * c.r2x - A.vy - A.w * c.r1x;
            var dPt = c.massT * -(dvx * c.tx + dvy * c.ty);
            var maxPt = FRICTION * c.pn, pt0 = c.pt;
            c.pt = Math.max(-maxPt, Math.min(maxPt, pt0 + dPt));
            dPt = c.pt - pt0;
            applyImpulse(A, B, c, dPt * c.tx, dPt * c.ty);
          });
        });
      }

      bodies.forEach(function (b) {
        b.x += b.vx * SIM_DT; b.y += b.vy * SIM_DT; b.th += b.w * SIM_DT;
      });
    }

    var recorded = [];
    var total = Math.ceil((SCENE_END + 0.1) / SIM_DT);
    for (var n = 0; n <= total; n++) {
      if (n % RECORD_EVERY === 0) {
        recorded.push(CUBES.map(function (cube, i) {
          return { x: bodies[i].x, y: bodies[i].y, th: bodies[i].th };
        }));
      }
      step();
    }
    return recorded;
  })();

  var FRAME_DT = SIM_DT * RECORD_EVERY;

  function sceneState(t) {
    var f = Math.max(0, Math.min(frames.length - 1.001, t / FRAME_DT));
    var i = Math.floor(f), k = f - i;
    return frames[i].map(function (a, n) {
      var b = frames[i + 1][n];
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, th: a.th + (b.th - a.th) * k };
    });
  }

  // The path each cube will take, from the start of the scene to its end.
  var paths = CUBES.map(function (cube, n) {
    var points = [];
    for (var t = SCENE_START; t <= SCENE_END; t += 1 / 30) {
      var p = sceneState(t)[n];
      points.push({ x: p.x + DEPTH.x / 2, y: p.y + DEPTH.y / 2 });
    }
    return points;
  });

  // ---- Drawing ----
  function ramp(t, from, to) {
    return Math.max(0, Math.min(1, (t - from) / (to - from)));
  }

  function corners(p) {
    var c = Math.cos(p.th), s = Math.sin(p.th);
    return [[-HALF, -HALF], [HALF, -HALF], [HALF, HALF], [-HALF, HALF]].map(function (v) {
      return { x: p.x + v[0] * c - v[1] * s, y: p.y + v[0] * s + v[1] * c };
    });
  }

  // Sorts the four edges of the front face: those with a receding face behind them
  // (returned as quads) and those on the cube's outer outline.
  function cubeParts(p) {
    var pts = corners(p);
    var parts = { front: pts, faces: [], outerEdges: [] };
    for (var i = 0; i < 4; i++) {
      var a = pts[i], b = pts[(i + 1) % 4];
      var nx = (a.x + b.x) / 2 - p.x, ny = (a.y + b.y) / 2 - p.y;     // outward normal
      if (nx * DEPTH.x + ny * DEPTH.y > 0.01) {
        parts.faces.push({
          quad: [a, b, { x: b.x + DEPTH.x, y: b.y + DEPTH.y }, { x: a.x + DEPTH.x, y: a.y + DEPTH.y }],
          upper: -ny > nx
        });
      } else {
        parts.outerEdges.push([a, b]);
      }
    }
    return parts;
  }

  function polygon(points) {
    ctx.moveTo(points[0].x, points[0].y);
    for (var i = 1; i < points.length; i++) { ctx.lineTo(points[i].x, points[i].y); }
    ctx.closePath();
  }

  function drawShadow(p, alpha) {
    var lift = REST_Y - p.y;                               // only for cubes on or near the table
    var strength = 0.13 * Math.max(0, 1 - lift / 12);
    if (strength <= 0) { return; }
    ctx.globalAlpha = alpha * strength;
    ctx.fillStyle = '#000000';
    ctx.beginPath();
    ctx.ellipse(p.x - 1.5, TABLE_Y + 0.6, SIDE * 0.78, 2.3, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // All receding faces are drawn before any front face, so a cube never paints
  // its side over the front of a neighbor standing in the same row.
  function drawCubes(state, alpha) {
    var parts = state.map(cubeParts);
    parts.forEach(function (part, n) {
      part.faces.forEach(function (face) {
        ctx.globalAlpha = alpha;
        ctx.fillStyle = CUBES[n].color;
        ctx.beginPath(); polygon(face.quad); ctx.fill();
        ctx.globalAlpha = alpha * (face.upper ? 0.38 : 0.1);
        ctx.fillStyle = face.upper ? '#ffffff' : '#000000';
        ctx.beginPath(); polygon(face.quad); ctx.fill();
        ctx.globalAlpha = alpha * 0.16;
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 0.3;
        ctx.beginPath(); polygon(face.quad); ctx.stroke();
      });
    });
    parts.forEach(function (part, n) {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = CUBES[n].color;
      ctx.beginPath(); polygon(part.front); ctx.fill();
      ctx.globalAlpha = alpha * 0.16;
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 0.3;
      ctx.beginPath(); polygon(part.front); ctx.stroke();
    });
  }

  // Segment masks: each cube becomes one flat region with a crisp outline, as a
  // segmenter returns it. Same two passes as the cubes, so masks overlap the same way.
  function drawMasks(state, alpha) {
    var parts = state.map(cubeParts);
    function flat(n, points) {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = CUBES[n].color;
      ctx.beginPath(); polygon(points); ctx.fill();
      ctx.globalAlpha = alpha * 0.34;
      ctx.fillStyle = CUBES[n].deep;
      ctx.beginPath(); polygon(points); ctx.fill();
    }
    parts.forEach(function (part, n) {
      part.faces.forEach(function (face) {
        flat(n, face.quad);
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = CUBES[n].deep;
        ctx.lineWidth = 0.9;
        ctx.beginPath();                                   // the three edges away from the front face
        ctx.moveTo(face.quad[1].x, face.quad[1].y);
        ctx.lineTo(face.quad[2].x, face.quad[2].y);
        ctx.lineTo(face.quad[3].x, face.quad[3].y);
        ctx.lineTo(face.quad[0].x, face.quad[0].y);
        ctx.stroke();
      });
    });
    parts.forEach(function (part, n) {
      flat(n, part.front);
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = CUBES[n].deep;
      ctx.lineWidth = 0.9;
      part.outerEdges.forEach(function (edge) {
        ctx.beginPath();
        ctx.moveTo(edge[0].x, edge[0].y);
        ctx.lineTo(edge[1].x, edge[1].y);
        ctx.stroke();
      });
    });
  }

  // Predicted path: a colored line with a white casing and a dot at its end.
  function drawPath(cube, points, drawn, alpha) {
    var first = points[0], final = points[points.length - 1];
    var moves = Math.abs(final.x - first.x) + Math.abs(final.y - first.y) > 2;
    if (!moves) { return; }
    var last = Math.max(1, Math.round((points.length - 1) * drawn));
    ['#ffffff', cube.deep].forEach(function (color, pass) {
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = pass === 0 ? 2.3 : 1.2;
      ctx.beginPath();
      ctx.moveTo(first.x, first.y);
      for (var i = 1; i <= last; i++) { ctx.lineTo(points[i].x, points[i].y); }
      ctx.stroke();
    });
    if (drawn >= 1) {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(final.x, final.y, 2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = cube.deep;
      ctx.beginPath(); ctx.arc(final.x, final.y, 1.3, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawLabel(label, alpha) {
    ctx.font = '600 6.4px Inter, "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    var width = ctx.measureText(label).width;
    var right = W - 3, left = right - width - 7, top = 3.5, bottom = 14.5;   // top-right, clear of the cubes
    ctx.globalAlpha = alpha * 0.5;
    ctx.fillStyle = '#16171a';
    ctx.beginPath();
    ctx.moveTo(left + 2, top);
    ctx.arcTo(right, top, right, bottom, 2);
    ctx.arcTo(right, bottom, left, bottom, 2);
    ctx.arcTo(left, bottom, left, top, 2);
    ctx.arcTo(left, top, right, top, 2);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, left + 3.5, bottom - 3.3);
  }

  function draw(t) {
    var scale = Math.min(canvas.width / W, canvas.height / H);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, (canvas.width - W * scale) / 2, (canvas.height - H * scale) / 2);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    var reset = ramp(t, T_RESET, LOOP);                    // 0 -> 1 while cross-fading to the start
    var overlay = 1 - reset;
    var masks = ramp(t, T_MASK, T_MASK + 0.6) * overlay;
    var drawn = ramp(t, T_PRED, T_DRAWN);
    var state = sceneState(Math.min(SCENE_END, SCENE_START + Math.max(0, t - T_PLAY)));

    ctx.save();                                            // move in on the cubes
    ctx.translate(FOCUS.x, FOCUS.y);
    ctx.scale(ZOOM, ZOOM);
    ctx.translate(-FOCUS.x, -FOCUS.y);

    var layers = [{ state: state, alpha: 1 - reset }];
    if (reset > 0) { layers.push({ state: sceneState(SCENE_START), alpha: reset }); }
    layers.forEach(function (layer) {
      layer.state.forEach(function (p) { drawShadow(p, layer.alpha); });
      drawCubes(layer.state, layer.alpha);
    });

    if (masks > 0) { drawMasks(state, masks); }
    if (t >= T_PRED) {
      CUBES.forEach(function (cube, n) { drawPath(cube, paths[n], drawn, overlay); });
    }
    ctx.restore();

    drawLabel(t < T_MASK + 0.3 ? 'video' : (t < T_PRED ? 'segment masks' : 'predicted motion'), 1);
    ctx.globalAlpha = 1;
  }

  // ---- Sizing and playback ----
  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.max(1, Math.round(canvas.clientWidth * dpr));
    var h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  }

  var STILL_AT = 5.6;    // frame shown when animation is not wanted
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var visible = true;
  var startedAt = null;
  var rafId = null;

  function frame(now) {
    rafId = null;
    if (startedAt === null) { startedAt = now; }
    draw(((now - startedAt) / 1000) % LOOP);
    if (visible) { rafId = requestAnimationFrame(frame); }
  }

  function refresh() {
    resize();
    if (reduceMotion) {
      draw(STILL_AT);
    } else if (visible && rafId === null) {
      rafId = requestAnimationFrame(frame);
    }
  }

  if ('ResizeObserver' in window) {
    new ResizeObserver(refresh).observe(canvas);
  } else {
    window.addEventListener('resize', refresh);
  }

  if (!reduceMotion && 'IntersectionObserver' in window) {
    new IntersectionObserver(function (entries) {
      visible = entries[0].isIntersecting;
      refresh();
    }).observe(canvas);
  }

  if (document.fonts && document.fonts.ready) {   // redraw once the web font has loaded
    document.fonts.ready.then(refresh);
  }
  refresh();
})();
