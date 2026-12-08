/* Concept animation for the MaskWM publication entry.
   A drawn illustration in the spirit of the paper's real-world cube scenes,
   not experimental results: toy cubes are stacked on a table, each cube is
   covered by its segment mask, the motion of every cube is drawn ahead of
   time, and then the top of the stack falls along those paths. */
(function () {
  'use strict';

  var canvas = document.querySelector('canvas[data-teaser="maskwm"]');
  if (!canvas || !canvas.getContext) { return; }
  var ctx = canvas.getContext('2d');

  // World units: 160 x 90 (16:9).
  var W = 160, H = 90;
  var SIDE = 10;                    // cube edge
  var HALF = SIDE / 2;
  var DEPTH = { x: 3, y: -3 };      // the cube's receding edges (oblique view)
  var REST_Y = 65;                  // center height of a cube standing on the table
  var ZOOM = 1.35, FOCUS = { x: 82, y: 56 };   // the cubes are drawn enlarged about this point

  // ---- Timeline (seconds) ----
  var T_MASK = 1.5;                 // segment masks fade in
  var T_PRED = 3.0;                 // predicted paths start to draw
  var T_DRAWN = 4.2;                // ... and are complete
  var T_PLAY = 4.4;                 // the stack starts to fall
  var T_RESET = 7.6;                // cross-fade back to the start
  var LOOP = 8.2;

  // ---- Scripted scene ----
  // Scene time starts a little into the tip, so the fall is not preceded by a long still.
  var SCENE_START = 0.7, SCENE_END = 3.3;
  var TIP_A = 0.004, TIP_K = 3.2, RELEASE = 0.75;     // tip angle = A * (cosh(K t) - 1)
  var GRAVITY = 70;
  var PIVOT = { x: 79, y: 50 };     // top-right corner of the second cube
  var tRelease = Math.acosh(RELEASE / TIP_A + 1) / TIP_K;
  var releaseSpin = TIP_A * TIP_K * Math.sinh(TIP_K * tRelease);

  var CUBES = [
    { color: '#8fd3de', deep: '#1098ad', rest: { x: 50,   y: 65 } },                      // side stack, bottom
    { color: '#f0a3a3', deep: '#e03131', rest: { x: 50.6, y: 55 } },                      // side stack, top
    { color: '#f6b888', deep: '#e8590c', rest: { x: 74,   y: 65 } },                      // tower, bottom
    { color: '#93bdea', deep: '#1971c2', rest: { x: 74,   y: 55 } },                      // tower, second
    { color: '#b7d98c', deep: '#5c940d', arm: { x: -1, y: -5 },  push: 6, slide: 1 },     // tower, third (falls)
    { color: '#f5dc86', deep: '#e0a100', arm: { x: 2,  y: -15 }, push: 0, slide: 6 }      // tower, top (falls)
  ];

  // Work out where and when each falling cube lands.
  CUBES.forEach(function (cube) {
    if (!cube.arm) { return; }
    var c = Math.cos(RELEASE), s = Math.sin(RELEASE);
    var a = cube.arm;
    cube.from = { x: PIVOT.x + a.x * c - a.y * s, y: PIVOT.y + a.x * s + a.y * c };
    cube.vx = releaseSpin * (-a.x * s - a.y * c) + cube.push;
    cube.vy = releaseSpin * (a.x * c - a.y * s);
    cube.fall = (-cube.vy + Math.sqrt(cube.vy * cube.vy + 2 * GRAVITY * (REST_Y - cube.from.y))) / GRAVITY;
  });

  function cubePose(cube, t) {
    if (!cube.arm) { return { x: cube.rest.x, y: cube.rest.y, th: 0 }; }
    if (t < tRelease) {                                   // tipping as one piece
      var th = TIP_A * (Math.cosh(TIP_K * t) - 1);
      var c = Math.cos(th), s = Math.sin(th);
      return { x: PIVOT.x + cube.arm.x * c - cube.arm.y * s, y: PIVOT.y + cube.arm.x * s + cube.arm.y * c, th: th };
    }
    var f = t - tRelease;
    if (f < cube.fall) {                                  // in the air, turning half over
      return {
        x: cube.from.x + cube.vx * f,
        y: cube.from.y + cube.vy * f + 0.5 * GRAVITY * f * f,
        th: RELEASE + (Math.PI - RELEASE) * (f / cube.fall)
      };
    }
    var landed = f - cube.fall;                           // on the table, sliding to a stop
    return {
      x: cube.from.x + cube.vx * cube.fall + cube.slide * (1 - Math.exp(-7 * landed)),
      y: REST_Y,
      th: Math.PI
    };
  }

  function sceneState(t) {
    return CUBES.map(function (cube) { return cubePose(cube, t); });
  }

  // The path each cube will take, from the start of the scene to its end.
  var PATH_STEP = 1 / 30;
  var paths = CUBES.map(function (cube) {
    var points = [];
    for (var t = SCENE_START; t <= SCENE_END; t += PATH_STEP) {
      var p = cubePose(cube, t);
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

  // The faces of the cube that recede from the viewer, as [quad, isUpperFace] pairs.
  function recedingFaces(p, pts) {
    var faces = [];
    for (var i = 0; i < 4; i++) {
      var a = pts[i], b = pts[(i + 1) % 4];
      var nx = (a.x + b.x) / 2 - p.x, ny = (a.y + b.y) / 2 - p.y;     // outward normal
      if (nx * DEPTH.x + ny * DEPTH.y > 0.01) {
        faces.push({
          quad: [a, b, { x: b.x + DEPTH.x, y: b.y + DEPTH.y }, { x: a.x + DEPTH.x, y: a.y + DEPTH.y }],
          upper: -ny > nx
        });
      }
    }
    return faces;
  }

  function polygon(points) {
    ctx.moveTo(points[0].x, points[0].y);
    for (var i = 1; i < points.length; i++) { ctx.lineTo(points[i].x, points[i].y); }
    ctx.closePath();
  }

  function drawShadow(p, alpha) {
    var lift = REST_Y - p.y;                               // only for cubes on or near the table
    var strength = 0.13 * Math.max(0, 1 - lift / 26);
    if (strength <= 0) { return; }
    ctx.globalAlpha = alpha * strength;
    ctx.fillStyle = '#000000';
    ctx.beginPath();
    ctx.ellipse(p.x - 1.5, REST_Y + HALF + 0.6, SIDE * 0.78, 2.3, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawCube(cube, p, alpha) {
    var pts = corners(p);
    var faces = recedingFaces(p, pts);
    faces.forEach(function (face) {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = cube.color;
      ctx.beginPath(); polygon(face.quad); ctx.fill();
      ctx.globalAlpha = alpha * (face.upper ? 0.38 : 0.1);
      ctx.fillStyle = face.upper ? '#ffffff' : '#000000';
      ctx.beginPath(); polygon(face.quad); ctx.fill();
    });
    ctx.globalAlpha = alpha;
    ctx.fillStyle = cube.color;
    ctx.beginPath(); polygon(pts); ctx.fill();
    ctx.globalAlpha = alpha * 0.16;
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 0.3;
    ctx.beginPath(); polygon(pts);
    faces.forEach(function (face) { polygon(face.quad); });
    ctx.stroke();
  }

  // Outline of everything the cube covers on screen (front face plus receding faces).
  function silhouette(p) {
    var all = [];
    corners(p).forEach(function (c) {
      all.push(c, { x: c.x + DEPTH.x, y: c.y + DEPTH.y });
    });
    all.sort(function (a, b) { return a.x - b.x || a.y - b.y; });
    function turn(o, a, b) { return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x); }
    function half(points) {
      var hull = [];
      points.forEach(function (pt) {
        while (hull.length >= 2 && turn(hull[hull.length - 2], hull[hull.length - 1], pt) <= 0) { hull.pop(); }
        hull.push(pt);
      });
      hull.pop();
      return hull;
    }
    return half(all).concat(half(all.slice().reverse()));
  }

  // The cube's segment mask: one flat region with a crisp outline, as a segmenter returns it.
  function drawMask(cube, p, alpha) {
    var outline = silhouette(p);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = cube.color;                            // flatten the shaded faces into one region
    ctx.beginPath(); polygon(outline); ctx.fill();
    ctx.globalAlpha = alpha * 0.34;
    ctx.fillStyle = cube.deep;
    ctx.beginPath(); polygon(outline); ctx.fill();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = cube.deep;
    ctx.lineWidth = 0.9;
    ctx.beginPath(); polygon(outline); ctx.stroke();
  }

  // Predicted path: a colored line with a white casing and a dot at its end.
  function drawPath(cube, points, drawn, alpha) {
    var last = Math.max(1, Math.round((points.length - 1) * drawn));
    var end = points[last];
    var moves = Math.abs(points[points.length - 1].x - points[0].x) > 1;
    if (moves) {
      ['#ffffff', cube.deep].forEach(function (color, pass) {
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = color;
        ctx.lineWidth = pass === 0 ? 2.3 : 1.2;
        ctx.beginPath();
        ctx.moveTo(points[0].x, points[0].y);
        for (var i = 1; i <= last; i++) { ctx.lineTo(points[i].x, points[i].y); }
        ctx.stroke();
      });
    }
    if (moves && drawn >= 1) {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(end.x, end.y, 2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = cube.deep;
      ctx.beginPath(); ctx.arc(end.x, end.y, 1.3, 0, Math.PI * 2); ctx.fill();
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
    var sceneTime = Math.min(SCENE_END, SCENE_START + Math.max(0, t - T_PLAY));
    var state = sceneState(sceneTime);

    ctx.save();                                            // move in on the cubes
    ctx.translate(FOCUS.x, FOCUS.y);
    ctx.scale(ZOOM, ZOOM);
    ctx.translate(-FOCUS.x, -FOCUS.y);

    var layers = [{ state: state, alpha: 1 - reset }];
    if (reset > 0) { layers.push({ state: sceneState(SCENE_START), alpha: reset }); }
    layers.forEach(function (layer) {
      [0, 2, 4, 5].forEach(function (i) { drawShadow(layer.state[i], layer.alpha); });
      CUBES.forEach(function (cube, i) { drawCube(cube, layer.state[i], layer.alpha); });
    });

    if (masks > 0) {
      CUBES.forEach(function (cube, i) { drawMask(cube, state[i], masks); });
    }
    if (t >= T_PRED) {
      CUBES.forEach(function (cube, i) { drawPath(cube, paths[i], drawn, overlay); });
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

  var STILL_AT = 5.75;   // frame shown when animation is not wanted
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
