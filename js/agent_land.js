/* Real land: Batangas in 3D from satellite pictures and measured heights (three.js r147, the copy the site carries).
 *
 * Agents' websites (js/agent_page.js) fly over it from listing to listing; Find an agent (js/agent_directory.js) is
 * searched by tapping its towns. Pictures: Copernicus Sentinel-2, 2025 to 2026. Heights: Copernicus DEM, 30 m, drawn
 * 1.7 times taller so hills read. Both are free with the credit line in CREDIT. Files: assets/land/.
 *
 *   SEA_AGENT_LAND.open(stage, options)   a promise of the moving land; it fails where 3D or the files are missing
 *   SEA_AGENT_LAND.flat(stage, options)   the same picture lying flat, for data savers and devices without 3D
 *   SEA_AGENT_LAND.still(slug)            a finished picture of one town ("batangas" for the province)
 *   SEA_AGENT_LAND.patch(slug, name)      one town cut from the satellite picture
 *   SEA_AGENT_LAND.spot(listing)          where a listing stands on the map, from its pin or its town; null outside Batangas
 *
 * It draws only while something moves, so an idle page costs nothing, and it lets go of the graphics memory by itself
 * when its stage leaves the page. */
(function (root) {
  "use strict";
  var DIR = "assets/land/", CREDIT = "Satellite picture: contains modified Copernicus Sentinel data 2025 to 2026";
  // The map is 1000 wide (tools/batangas_map.js): these turn a pin into a place on it.
  var WEST = 120.49072554, NORTH = 14.23867318, KX = 1019.62726, KY = 1050.30668;
  var S = 100, X0 = -160, Y0 = -170, W0 = 1320, H0 = 960, GW = 660, GH = 480, UP = 1.7 / 105 / S;
  var D = null, TOWNS = [], hs = null, X = function (x) { return (x - 500) / S; }, Z = function (y) { return (y - 374) / S; };
  function data() {
    if (!D && root.ESREALTY_MAP_DATA) { D = root.ESREALTY_MAP_DATA; TOWNS = D.towns.map(function (t) { return { slug: t.slug, name: t.name, at: t.at, polys: subpaths(t.d) }; }); }
    return D;
  }
  function raw(slug) { return data() ? D.towns.filter(function (t) { return t.slug === slug; })[0] : null; }
  function need(src, name) { return root.ESREALTY_UTIL.loadScriptOnce(src, name); }
  function picture(src) { return new Promise(function (ok, no) { var i = new Image(); i.onload = function () { ok(i); }; i.onerror = no; i.src = src; }); }

  function readHeights() {
    if (hs) return; var b = atob(root.SEA_LAND_HEIGHT), i, v = 0; hs = new Float32Array(GW * GH);
    for (i = 0; i < hs.length; i++) { v = (b.charCodeAt(i) + (i % GW ? v : 0)) & 255; hs[i] = v / 255 * (v / 255) * 2160 * UP; }
    root.SEA_LAND_HEIGHT = "read";
  }
  /* Height of the ground at a map point, in scene units. */
  function ground(x, y) {
    if (!hs) return 0; var a = Math.min(GW - 1.001, Math.max(0, (x - X0) / 2 - .5)), b = Math.min(GH - 1.001, Math.max(0, (y - Y0) / 2 - .5)), i = a | 0, j = b | 0, u = a - i, v = b - j, k = j * GW + i;
    return (hs[k] * (1 - u) + hs[k + 1] * u) * (1 - v) + (hs[k + GW] * (1 - u) + hs[k + GW + 1] * u) * v;
  }
  function subpaths(d) { return d.split(/(?=M)/).map(function (p) { var n = (p.match(/-?\d+(\.\d+)?/g) || []).map(Number), o = []; for (var i = 0; i + 1 < n.length; i += 2) o.push([n[i], n[i + 1]]); return o; }).filter(function (p) { return p.length > 2; }); }
  function inside(pt, poly) { var c = false; for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) { var a = poly[i], b = poly[j]; if ((a[1] > pt[1]) !== (b[1] > pt[1]) && pt[0] < (b[0] - a[0]) * (pt[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
  function townOf(x, y) { for (var i = 0; i < TOWNS.length; i++) if (TOWNS[i].polys.some(function (p) { return inside([x, y], p); })) return TOWNS[i].slug; return ""; }

  /* Haze is cool, and warmer towards the sun in the south-east. Land, lines and sky share it, so the far edge melts away. */
  var AIR = "const vec3 SUN=vec3(.62,.34,.70);\nvec3 haze(vec3 d){float s=pow(max(dot(normalize(vec3(d.x,0.,d.z)),normalize(vec3(SUN.x,0.,SUN.z))),0.),3.);return mix(vec3(.885,.935,.958),vec3(.995,.945,.885),s*.8);}\nconst vec3 DEEP=vec3(.224,.431,.531);vec3 shine(vec3 c,vec3 r,float wet){return mix(c,vec3(.72,.86,.93),wet*(.10+.62*pow(1.-abs(r.y),5.)));}\nfloat away(vec2 m){return smoothstep(430.,680.,length(vec2(m.x-470.,min(m.y-430.,0.))))*smoothstep(700.,380.,m.y);}\nvec3 rest(vec3 c){return mix(mix(vec3(dot(c,vec3(.3,.59,.11))),c,.45),vec3(.87,.92,.94),.42);}\n";

  function mount(stage, o, wide) {
    var T = root.THREE, W = 1, H = 1, renderer = new T.WebGLRenderer({ antialias: true, powerPreference: "low-power" }), dead = false;
    var cv = renderer.domElement, scene = new T.Scene(), cam = new T.PerspectiveCamera(38, 1, .05, 90), V3 = T.Vector3; cv.setAttribute("aria-hidden", "true"); cv.style.opacity = 0; stage.appendChild(cv);
    var names = document.createElement("div"); names.className = "al-tags"; if (!o.live) names.setAttribute("aria-hidden", "true"); stage.appendChild(names);
    var U = { wide: { value: null }, near: { value: null }, mask: { value: null }, veil: { value: 0 }, sharp: { value: 0 }, far: { value: 6 }, res: { value: new T.Vector2(1, 1) } };

    var sky = new T.Mesh(new T.SphereGeometry(60, 32, 24), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, vertexShader: "varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);}",
      fragmentShader: AIR + "varying vec3 d;void main(){vec3 n=normalize(d);float t=1.-exp(-max(n.y,0.)*4.2);gl_FragColor=vec4(mix(haze(n),vec3(.50,.725,.90),t),1.);}" })); sky.frustumCulled = false; sky.renderOrder = -1; scene.add(sky);

    var land = null, lines = {}, state = {}, tags = [], ready = false;
    function build() {
      var lineUp = function (from, to, a, b, big, small) { var r = [], v = from; while (v < to) { r.push(v); v += v >= a && v < b ? small : big; } r.push(to); return r; };
      var fine = o.small ? 3 : 2, xs = lineUp(X0, X0 + W0, 540, 870, 5, fine), ys = lineUp(Y0, Y0 + H0, 90, 420, 5, fine), n = xs.length, m = ys.length, pos = new Float32Array(n * m * 3), at = new Float32Array(n * m * 2), idx = new Uint32Array((n - 1) * (m - 1) * 6), i, j, k = 0, q = 0;
      for (j = 0; j < m; j++) for (i = 0; i < n; i++, k++) { pos[k * 3] = X(xs[i]); pos[k * 3 + 1] = ground(xs[i], ys[j]); pos[k * 3 + 2] = Z(ys[j]); at[k * 2] = xs[i]; at[k * 2 + 1] = ys[j]; if (i && j) { idx[q++] = k - n - 1; idx[q++] = k - 1; idx[q++] = k; idx[q++] = k - n - 1; idx[q++] = k; idx[q++] = k - n; } }
      var g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(pos, 3)); g.setAttribute("at", new T.BufferAttribute(at, 2)); g.setIndex(new T.BufferAttribute(idx, 1));
      land = new T.Mesh(g, new T.ShaderMaterial({ uniforms: U, vertexShader: "attribute vec2 at;varying vec2 m;varying vec3 w;void main(){m=at;w=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}",
        fragmentShader: AIR + "uniform sampler2D wide,near,mask;uniform float veil,sharp,far;varying vec2 m;varying vec3 w;\nvoid main(){\n vec3 c=texture2D(wide,vec2((m.x+160.)/1320.,1.-(m.y+170.)/960.)).rgb;\n vec2 n=(m-vec2(570.,120.))/280.;vec2 e=smoothstep(vec2(0.),vec2(.07),n)*smoothstep(vec2(0.),vec2(.07),1.-n);\n if(e.x*e.y*sharp>0.)c=mix(c,texture2D(near,vec2(n.x,1.-n.y)).rgb,e.x*e.y*sharp);\n c=mix(DEEP,c,smoothstep(0.,130.,m.x+160.)*smoothstep(0.,90.,790.-m.y));vec3 v=w-cameraPosition;float d=length(v);vec3 r=v/d,air=haze(r);c=shine(c,r,smoothstep(.05,.16,c.b-c.r));\n float on=texture2D(mask,vec2(m.x/1000.,1.-m.y/748.)).r;if(m.x<0.||m.x>1000.||m.y<0.||m.y>748.)on=0.;\n c=mix(c,rest(c),veil*(1.-on));\n float f=1.-exp(-pow(d/far,2.4));f=max(f,away(m));\n gl_FragColor=vec4(mix(c,air,f),1.);}" }));
      land.frustumCulled = false; scene.add(land);
      var open = new T.Mesh(new T.PlaneGeometry(120, 120), new T.ShaderMaterial({ uniforms: U, vertexShader: "varying vec3 w;void main(){w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}",
        fragmentShader: AIR + "uniform float veil,far;varying vec3 w;void main(){vec3 v=w-cameraPosition;float d=length(v);vec3 r=v/d,c=shine(DEEP,r,1.);c=mix(c,rest(c),veil);gl_FragColor=vec4(mix(c,haze(r),max(away(w.xz*100.+vec2(500.,374.)),1.-exp(-pow(d/far,2.4)))),1.);}" })); open.rotation.x = -Math.PI / 2; open.position.y = -.012; open.frustumCulled = false; scene.add(open);
      TOWNS.forEach(function (t) { lines[t.slug] = outline(t); scene.add(lines[t.slug]); });
    }
    /* Town borders laid over the ground, the same width on screen near or far. */
    function outline(t) {
      var A = [], B = [], sd = [], idx = [];
      t.polys.forEach(function (p) {
        var r = []; p.forEach(function (a, i) { var b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(l / 2.5)); for (var k = 0; k < n; k++) { var x = a[0] + (b[0] - a[0]) * k / n, y = a[1] + (b[1] - a[1]) * k / n; r.push([X(x), ground(x, y) + .0035, Z(y)]); } });
        r.forEach(function (a, i) { var b = r[(i + 1) % r.length], k = A.length / 3; if (Math.abs(a[0] - b[0]) + Math.abs(a[2] - b[2]) < 1e-5) return; [[a, b, 1], [a, b, -1], [b, a, -1], [b, a, 1]].forEach(function (v) { A.push.apply(A, v[0]); B.push.apply(B, v[1]); sd.push(v[2]); }); idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); });
      });
      var g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(A, 3)); g.setAttribute("other", new T.Float32BufferAttribute(B, 3)); g.setAttribute("side", new T.Float32BufferAttribute(sd, 1)); g.setIndex(idx);
      var m = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { res: U.res, far: U.far, wide: { value: 2 }, tone: { value: new T.Color(1, 1, 1) }, show: { value: 0 } },
        vertexShader: "attribute vec3 other;attribute float side;uniform vec2 res;uniform float wide;varying float d;void main(){vec4 a=projectionMatrix*viewMatrix*vec4(position,1.),b=projectionMatrix*viewMatrix*vec4(other,1.);d=a.w;if(a.w<.04||b.w<.04){gl_Position=vec4(2.,2.,2.,1.);return;}vec2 t=(b.xy/b.w-a.xy/a.w)*res;t/=max(length(t),1e-4);a.xy+=(vec2(-t.y,t.x)*side-t*.6)*wide/res*a.w;a.z-=.0012*a.w;gl_Position=a;}",
        fragmentShader: "uniform vec3 tone;uniform float show,far;varying float d;void main(){gl_FragColor=vec4(tone,show*exp(-pow(d/far,2.4)));}" }));
      m.visible = false; m.frustumCulled = false; m.renderOrder = 2; return m;
    }
    /* Which towns stay in full colour while the rest steps back. */
    var mc = document.createElement("canvas"); mc.width = 1024; mc.height = 766; var mg = mc.getContext("2d"), mt = new T.CanvasTexture(mc); mt.generateMipmaps = false; mt.minFilter = T.LinearFilter; U.mask.value = mt;
    function mask(list) { mg.setTransform(1, 0, 0, 1, 0, 0); mg.fillStyle = "#000"; mg.fillRect(0, 0, 1024, 766); mg.setTransform(1.024, 0, 0, 1.024, 0, 0); mg.fillStyle = mg.strokeStyle = "#fff"; mg.lineWidth = 1.5; mg.lineJoin = "round"; list.forEach(function (s) { var p = new Path2D(raw(s).d); mg.fill(p); mg.stroke(p); }); mt.needsUpdate = true; }

    /* Signs standing on the ground. */
    function pins(items) { tags.forEach(function (t) { t.e.remove(); }); tags = (items || []).map(function (it) { var e = document.createElement(it.tap ? "button" : "span"); if (it.tap) { e.type = "button"; e.onclick = it.tap; } e.className = "al-pin " + (it.cls || ""); e.innerHTML = it.html; names.appendChild(e); return { e: e, at: it.at, shift: it.shift || 0, first: it.first || 0, show: it.show, w: 0 }; }); wake(); }

    var K = ["x", "z", "dist", "az", "pol", "ox", "oy"], at = { x: 0, z: 0, dist: 14, az: 0, pol: .8, ox: 0, oy: 0 }, from = at, to = Object.assign({}, at), t0 = 0, len = 0, arc = 0, drift = [0, 0], driftTo = [0, 0], spin = 0, spinTo = 0, running = false, last = 0, active = "", v3 = new V3(), veilTo = 0, lift = 0, slow = 0;
    function place() {
      var az = at.az + drift[0] * .035 + spin, pol = Math.min(1.44, Math.max(.05, at.pol + drift[1] * .02)), gx = at.x * S + 500, gy = at.z * S + 374, y = ground(gx, gy) * Math.min(1, 6 / at.dist);
      cam.position.set(at.x + Math.sin(az) * Math.sin(pol) * at.dist, y + Math.cos(pol) * at.dist, at.z + Math.cos(az) * Math.sin(pol) * at.dist);
      var low = ground(cam.position.x * S + 500, cam.position.z * S + 374) + .06; if (cam.position.y < low) cam.position.y = low;
      cam.lookAt(at.x, y, at.z); cam.setViewOffset(W, H, -at.ox * W, -at.oy * H, W, H); cam.updateMatrixWorld(); U.far.value = 2.6 + at.dist * 1.75;
    }
    function put() {
      var boxes = []; tags.slice().sort(function (a, b) { return b.first - a.first; }).forEach(function (t) {
        var on = !t.show || t.show === active || t.show === "*"; v3.set(X(t.at[0]), ground(t.at[0], t.at[1]), Z(t.at[1])).project(cam); var x = (v3.x + 1) / 2 * W + t.shift, y = (1 - v3.y) / 2 * H, ok = on && v3.z < 1 && x > -60 && x < W + 60 && y > 0 && y < H + 30;
        if (ok && t.first) { if (!t.w) { t.e.classList.remove("mini"); t.w = t.e.offsetWidth; t.h = t.e.offsetHeight; } var hit = function (w, h) { return boxes.some(function (b) { return Math.abs(b[0] - x) < (b[2] + w) / 2 + 3 && Math.abs(b[1] - y) < (b[3] + h) / 2 + 1; }); }, edge = function (w) { return x - w / 2 < 4 || x + w / 2 > W - 4; }, w = t.w, h = t.h, mini = hit(w, h) || edge(w); if (mini) { w = h = 34; ok = !hit(w, h) && !edge(w); } if (ok) boxes.push([x, y, w, h]); t.e.classList.toggle("mini", mini); }
        t.e.classList.toggle("off", !ok); if (ok) t.e.style.transform = "translate(" + x.toFixed(1) + "px," + y.toFixed(1) + "px) translate(-50%,-100%)";
      });
    }
    function ease(t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
    /* No graphics chip, or a tired phone: from here on each view is drawn once, without the glide, so a tap is never kept waiting. */
    function rest() { o.reduced = true; driftTo = drift.slice(); Object.assign(at, to); len = 0; }
    function frame(now) {
      if (dead || !running) { running = false; return; } if (!o.reduced) { slow = now - last > 100 ? slow + 1 : 0; if (slow > 2) rest(); }
      var dt = Math.min(.05, (now - last) / 1000 || .016), busy = false, e = 1 - Math.exp(-dt * 5); last = now;
      if (len) { var t = Math.min(1, (now - t0) / len), k = ease(t); K.forEach(function (n) { at[n] = from[n] + (to[n] - from[n]) * k; }); at.dist += Math.sin(Math.PI * k) * arc; if (t < 1) busy = true; else { len = 0; Object.assign(at, to); } }
      [0, 1].forEach(function (i) { var d = driftTo[i] - drift[i]; if (Math.abs(d) > .003) { drift[i] += d * e; busy = true; } });
      if (Math.abs(spinTo - spin) > .001) { spin += (spinTo - spin) * (o.reduced ? 1 : 1 - Math.exp(-dt * 9)); busy = true; }
      [[U.veil, veilTo], [U.sharp, U.near.value ? 1 : 0]].forEach(function (u) { var d = u[1] - u[0].value; if (Math.abs(d) > .004) { u[0].value += o.reduced ? d : d * e; busy = true; } else u[0].value = u[1]; });
      place(); if (ready) { renderer.render(scene, cam); put(); } if (busy) requestAnimationFrame(frame); else running = false;
    }
    function wake() { if (!running && !dead && !document.hidden && ready) { running = true; last = performance.now(); requestAnimationFrame(frame); } }
    function size() { if (!stage.isConnected) { end(); return; } var r = stage.getBoundingClientRect(); W = Math.max(1, r.width); H = Math.max(1, r.height); renderer.setPixelRatio(Math.min(root.devicePixelRatio || 1, W < 700 ? 1.75 : 2)); renderer.setSize(W, H, false); U.res.value.set(W, H); cam.aspect = W / H; cam.updateProjectionMatrix(); tags.forEach(function (t) { t.w = 0; }); wake(); }
    var ro = new ResizeObserver(size);

    if (matchMedia("(hover:hover) and (pointer:fine)").matches && !o.reduced) stage.parentNode.addEventListener("pointermove", function (e) { if (o.reduced) return; driftTo = [(e.clientX / root.innerWidth - .5) * 2, (e.clientY / root.innerHeight - .5) * 2]; wake(); });
    /* Drag sideways to look around. Up and down still scrolls the page. */
    var down = null, hot = "", ray = new T.Raycaster();
    function under(e) { var r = cv.getBoundingClientRect(), p, i; ray.setFromCamera({ x: (e.clientX - r.left) / r.width * 2 - 1, y: 1 - (e.clientY - r.top) / r.height * 2 }, cam); p = ray.ray.origin.clone(); if (ray.ray.direction.y > -.005) return ""; for (i = 0; i < 900; i++) { p.addScaledVector(ray.ray.direction, .004 + Math.max(0, p.y - .15) * .5); var x = p.x * S + 500, y = p.z * S + 374; if (p.y <= ground(x, y)) return townOf(x, y); } return ""; }
    var onDown = function (e) { down = { x: e.clientX, s: spinTo, far: 0 }; }, onMove = function (e) { if (!down) return; var d = e.clientX - down.x; down.far = Math.max(down.far, Math.abs(d)); if (down.far > 6) { spinTo = Math.max(-1.5, Math.min(1.5, down.s - d * .0045)); wake(); } }, onUp = function (e) { if (down && down.far <= 6 && o.onPick && e.target === cv) { var s = under(e); if (s) o.onPick(s); } down = null; }, onOut = function () { down = null; };
    cv.addEventListener("pointerdown", onDown); root.addEventListener("pointermove", onMove); root.addEventListener("pointerup", onUp); root.addEventListener("pointercancel", onOut); document.addEventListener("visibilitychange", wake);
    if (o.onHover) cv.addEventListener("pointermove", function (e) { if (down || len) return; var s = under(e); if (s !== hot) { hot = s; cv.style.cursor = s ? "pointer" : ""; o.onHover(s); } });

    function tex(img) { var t = new T.Texture(img); t.anisotropy = Math.min(12, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true; return t; }
    function end() {
      if (dead) return; dead = true; ro.disconnect(); document.removeEventListener("visibilitychange", wake);
      root.removeEventListener("pointermove", onMove); root.removeEventListener("pointerup", onUp); root.removeEventListener("pointercancel", onOut);
      cv.remove(); names.remove(); renderer.dispose(); if (renderer.forceContextLoss) renderer.forceContextLoss();
    }
    function dress(s) { var a = state[s], l = lines[s]; if (!l) return; l.visible = !!a.line; if (a.line) { l.material.uniforms.tone.value.set(a.line); l.material.uniforms.wide.value = a.wide || 2; l.material.uniforms.show.value = a.show == null ? 1 : a.show; } }
    U.wide.value = tex(wide); build(); ready = true; ro.observe(stage); size();
    // The sharper picture around Lipa follows; the land is complete without it.
    picture(DIR + "near" + (o.small ? "-m" : "") + ".webp").then(function (n) { if (dead) return; U.near.value = tex(n); wake(); }).catch(function () {});
    return {
      pins: pins, wake: wake, end: end, show: function () { cv.style.opacity = 1; },
      towns: function (fn, veil) { var full = []; TOWNS.forEach(function (t) { var a = state[t.slug] = fn(t) || {}; if (a.full) full.push(t.slug); dress(t.slug); }); mask(full); veilTo = veil || 0; wake(); },
      view: function (v, show, ms) { active = show || ""; from = Object.assign({}, at); Object.assign(to, v); spinTo = 0; if (o.reduced) { Object.assign(at, to); len = 0; } else { t0 = performance.now(); len = ms || 1700; var far = Math.hypot(to.x - at.x, to.z - at.z); arc = Math.min(1.6, far * .55); } wake(); },
      jump: function (v) { Object.assign(at, v); Object.assign(to, v); len = 0; wake(); },
      xz: xz, three: { cam: cam, renderer: renderer }
    };
  }
  function xz(p) { return { x: X(p[0]), z: Z(p[1]) }; }

  function lite() { var c = root.navigator && root.navigator.connection; return !!(c && (c.saveData || /2g/.test(c.effectiveType || ""))); }
  function open(stage, o) {
    if (lite() || !root.WebGLRenderingContext || !data()) return Promise.reject(new Error("flat"));
    return Promise.all([picture(DIR + "wide" + (o.small ? "-m" : "") + ".webp"), need("vendor/three/three.min.js", "THREE"), need(DIR + "height.js", "SEA_LAND_HEIGHT")]).then(function (got) {
      if (!stage.isConnected) throw new Error("left");
      readHeights(); return mount(stage, o, got[0]);
    });
  }

  /* No 3D on this device, or saving data: the same satellite picture, flat. */
  function flat(stage, o) {
    if (!data()) return; var old = stage.querySelector(".al-flat"); if (old) old.remove();
    stage.insertAdjacentHTML("afterbegin", '<svg class="al-flat" viewBox="' + (o.box || "0 0 1000 748") + '" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><image href="' + DIR + 'flat.webp" width="1000" height="748" preserveAspectRatio="none"/>' +
      D.towns.filter(function (t) { return (o.towns || []).indexOf(t.slug) >= 0; }).map(function (t) { return '<path data-al="' + t.slug + '" d="' + t.d + '" fill="#fff" fill-opacity=".001" stroke="#fff" stroke-width="1.6" stroke-linejoin="round" vector-effect="non-scaling-stroke"' + (o.tap ? ' style="cursor:pointer"' : "") + "/>"; }).join("") + "</svg>");
    if (o.tap) stage.querySelectorAll("[data-al]").forEach(function (p) { p.addEventListener("click", function () { o.tap(p.getAttribute("data-al")); }); });
  }
  function mark(stage, slug) { stage.querySelectorAll("[data-al]").forEach(function (p) { p.setAttribute("stroke-width", p.getAttribute("data-al") === slug ? 5 : 1.6); }); }

  /* A part of the flat map that holds these places, as wide as 4:3. */
  function box(places) {
    var xs = places.map(function (p) { return p[0]; }), ys = places.map(function (p) { return p[1]; });
    var w = Math.min(1000, Math.max(420, Math.max.apply(null, xs) - Math.min.apply(null, xs) + 220, (Math.max.apply(null, ys) - Math.min.apply(null, ys) + 180) / .748)), h = w * .748;
    var x = Math.max(0, Math.min(1000 - w, (Math.max.apply(null, xs) + Math.min.apply(null, xs) - w) / 2)), y = Math.max(0, Math.min(748 - h, (Math.max.apply(null, ys) + Math.min.apply(null, ys) - h) / 2));
    return [x, y, w, h].map(function (v) { return v.toFixed(0); }).join(" ");
  }

  /* One town, cut from the same picture. The sharper one lies on top where the town is inside it. */
  function patch(slug, name) {
    var t = raw(slug); if (!t) return "";
    var n = t.d.match(/-?\d+(\.\d+)?/g).map(Number), xs = n.filter(function (_, i) { return !(i % 2); }), ys = n.filter(function (_, i) { return i % 2; });
    var a = Math.min.apply(null, xs), b = Math.min.apply(null, ys), c = Math.max.apply(null, xs), d = Math.max.apply(null, ys), h = Math.max(120, d - b + 22, (c - a + 22) / 1.25), w = h * 1.25;
    var m = root.innerWidth <= 760 ? "-m" : "", x = (a + c - w) / 2, y = (b + d - h) / 2, near = x >= 570 && x + w <= 850 && y >= 120 && y + h <= 400;
    return '<svg class="al-patch" viewBox="' + [x, y, w, h].map(function (v) { return v.toFixed(1); }).join(" ") + '" role="img" aria-label="' + (name || t.name) + '"><image href="' + DIR + (near ? "near" : "wide") + m + '.webp" ' +
      (near ? 'x="570" y="120" width="280" height="280"' : 'x="-160" y="-170" width="1320" height="960"') + ' preserveAspectRatio="none"/><path d="M-200 -200H1200V950H-200Z' + t.d + '" fill="#EAF2F4" fill-opacity=".5" fill-rule="evenodd"/><path d="' + t.d + '" fill="none" stroke="#fff" stroke-width="' + (h / 190).toFixed(2) + '" stroke-linejoin="round"/></svg>';
  }

  function plain(s) { return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\bsanto\b/g, "sto").replace(/\bsanta\b/g, "sta").replace(/\b(city|municipality|of|batangas)\b/g, " ").replace(/[^a-z]+/g, ""); }
  /* "Lipa", "Lipa City" and "City of Lipa" are one town; Batangas City keeps its name. */
  function townSlug(city) {
    if (!data()) return ""; var c = plain(city) || (/batangas/i.test(city || "") ? "batangascity" : "");
    var t = D.towns.filter(function (x) { return (plain(x.name) || "batangascity") === c; })[0]; return t ? t.slug : "";
  }
  function spot(l) {
    if (!data()) return null; var la = Number(l.latitude), lo = Number(l.longitude);
    if (l.latitude != null && l.longitude != null && isFinite(la) && isFinite(lo) && la) { var p = [(lo - WEST) * KX, (NORTH - la) * KY]; if (townOf(p[0], p[1])) return p; }
    var t = raw(townSlug(l.city)); return t ? [t.at[0], t.at[1]] : null;
  }

  root.SEA_AGENT_LAND = { open: open, flat: flat, mark: mark, box: box, patch: patch, spot: spot, xz: xz, townSlug: townSlug, lite: lite, CREDIT: CREDIT,
    at: function (slug) { var t = raw(slug); return t ? [t.at[0], t.at[1]] : null; }, bir: function (slug) { var t = raw(slug); return t && Number(t.bir) || 0; },
    towns: function () { return data() ? D.towns.map(function (t) { return t.slug; }) : []; }, still: function (slug) { return DIR + "towns/" + (/^[a-z-]+$/.test(slug || "") ? slug : "batangas") + ".webp"; } };
})(window);
