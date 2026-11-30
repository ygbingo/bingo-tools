const art = document.querySelector('#hero-art');
const canvas = document.querySelector('#tool-scene');
const rotate = document.querySelector('#rotate-scene');
const motion = matchMedia('(prefers-reduced-motion: no-preference)');

function roundedSquare(THREE, size) {
  const edge = size / 2;
  const radius = size * .17;
  const shape = new THREE.Shape();
  shape.moveTo(-edge + radius, -edge);
  shape.lineTo(edge - radius, -edge);
  shape.quadraticCurveTo(edge, -edge, edge, -edge + radius);
  shape.lineTo(edge, edge - radius);
  shape.quadraticCurveTo(edge, edge, edge - radius, edge);
  shape.lineTo(-edge + radius, edge);
  shape.quadraticCurveTo(-edge, edge, -edge, edge - radius);
  shape.lineTo(-edge, -edge + radius);
  shape.quadraticCurveTo(-edge, -edge, -edge + radius, -edge);
  return shape;
}

function createTile(THREE, size, color, inkColor) {
  const tile = new THREE.Group();
  const face = new THREE.ExtrudeGeometry(roundedSquare(THREE, size), {
    depth: size * .1,
    bevelThickness: size * .022,
    bevelSize: size * .025,
    bevelSegments: 3,
    curveSegments: 8,
  });
  tile.add(new THREE.Mesh(face, new THREE.MeshStandardMaterial({
    color, roughness: .32, metalness: .12,
  })));

  const symbol = new THREE.Group();
  symbol.position.z = size * .145;
  symbol.scale.setScalar(size);
  tile.add(symbol);
  return { tile, symbol, ink: new THREE.MeshBasicMaterial({ color: inkColor }) };
}

function stroke(THREE, group, points, material, thickness = .017) {
  const path = new THREE.CurvePath();
  const vertices = points.map(([x, y]) => new THREE.Vector3(x, y, 0));
  for (let index = 1; index < vertices.length; index += 1) {
    path.add(new THREE.LineCurve3(vertices[index - 1], vertices[index]));
  }
  group.add(new THREE.Mesh(new THREE.TubeGeometry(path, vertices.length * 5, thickness, 8), material));
}

function drawSymbols(THREE) {
  const signature = createTile(THREE, 1.72, 0xa5b6ff, 0x263f9c);
  const shape = new THREE.CatmullRomCurve3([
    [-.34, -.14], [-.18, .12], [-.065, .26], [-.025, .18], [-.17, -.19],
    [.005, -.055], [.11, .04], [.095, -.095], [.23, -.045], [.34, -.03],
  ].map(([x, y]) => new THREE.Vector3(x, y, 0)));
  signature.symbol.add(new THREE.Mesh(new THREE.TubeGeometry(shape, 64, .021, 8), signature.ink));
  stroke(THREE, signature.symbol, [[-.28, -.27], [.29, -.27]], signature.ink, .012);

  const image = createTile(THREE, 1.04, 0x93e2cb, 0x125749);
  stroke(THREE, image.symbol, [[-.32, -.24], [.32, -.24], [.32, .24], [-.32, .24], [-.32, -.24]], image.ink);
  stroke(THREE, image.symbol, [[-.29, -.16], [-.12, .015], [-.015, -.075], [.15, .095], [.29, -.067]], image.ink);
  const sun = new THREE.Mesh(new THREE.SphereGeometry(.038, 12, 8), image.ink);
  sun.position.set(-.16, .125, 0);
  image.symbol.add(sun);

  const totp = createTile(THREE, 1.08, 0xffd88c, 0x60371e);
  const dot = new THREE.SphereGeometry(.05, 14, 10);
  for (const y of [-.108, .108]) {
    for (const x of [-.2, 0, .2]) {
      const pin = new THREE.Mesh(dot, totp.ink);
      pin.position.set(x, y, 0);
      totp.symbol.add(pin);
    }
  }

  signature.tile.position.set(-.05, .1, .45);
  signature.tile.rotation.set(.12, -.28, -.13);
  image.tile.position.set(-1.45, -.52, .63);
  image.tile.rotation.set(-.12, .3, .25);
  totp.tile.position.set(1.42, .47, .48);
  totp.tile.rotation.set(-.22, -.16, -.23);

  return [
    { name: 'signature', object: signature.tile },
    { name: 'image', object: image.tile },
    { name: 'totp', object: totp.tile },
  ];
}

function initializeScene(THREE, context) {
  const renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-3, 3, 2, -2, .1, 40);
  camera.position.z = 10;
  scene.add(new THREE.HemisphereLight(0xd9e8ff, 0x4a5d89, 2.2));
  const keyLight = new THREE.DirectionalLight(0xffffff, 2.25);
  keyLight.position.set(-3, 5, 7);
  scene.add(keyLight);

  const group = new THREE.Group();
  scene.add(group);
  const tiles = drawSymbols(THREE);
  for (const tile of tiles) {
    tile.depth = tile.object.position.z;
    group.add(tile.object);
  }

  const orbitGeometry = new THREE.TorusGeometry(2.16, .009, 6, 96);
  for (const angle of [-.31, .26]) {
    const ring = new THREE.Mesh(orbitGeometry, new THREE.MeshBasicMaterial({
      color: 0xa8baff, transparent: true, opacity: .31,
    }));
    ring.scale.y = .57;
    ring.rotation.z = angle;
    ring.position.z = -.48;
    group.add(ring);
  }

  const views = [[-.15, -.18], [.28, .48], [-.31, -.57]];
  let viewIndex = 0;
  let [pitch, yaw] = views[0];
  let targetPitch = pitch;
  let targetYaw = yaw;
  let frame = 0;
  let lastTime = 0;
  let drag = null;
  let hoverTool = null;
  let focusTool = null;
  let available = true;
  group.rotation.set(pitch, yaw, 0);

  function render(time) {
    frame = 0;
    if (!available || !motion.matches) return;

    const delta = lastTime ? Math.min(time - lastTime, 64) : 16;
    lastTime = time;
    const blend = drag ? 1 : 1 - Math.exp(-delta / 65);
    const ease = (value, target) => Math.abs(value - target) < .001 ? target : value + (target - value) * blend;
    group.rotation.x = ease(group.rotation.x, targetPitch);
    group.rotation.y = ease(group.rotation.y, targetYaw);
    let changing = group.rotation.x !== targetPitch || group.rotation.y !== targetYaw;

    for (const { name, object, depth } of tiles) {
      const selected = name === (hoverTool ?? focusTool);
      const scale = selected ? 1.08 : 1;
      const position = selected ? depth + .2 : depth;
      object.scale.setScalar(ease(object.scale.x, scale));
      object.position.z = ease(object.position.z, position);
      changing ||= object.scale.x !== scale || object.position.z !== position;
    }

    renderer.render(scene, camera);
    if (changing) frame = requestAnimationFrame(render);
    else lastTime = 0;
  }

  function requestRender() {
    if (!frame && available && motion.matches) frame = requestAnimationFrame(render);
  }

  function resize() {
    if (!available || !motion.matches) return;

    const { width, height } = art.getBoundingClientRect();
    if (!width || !height) return;

    const aspect = width / height;
    const viewHeight = Math.max(3.6, 5.1 / aspect);
    camera.top = viewHeight / 2;
    camera.bottom = -camera.top;
    camera.right = camera.top * aspect;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(width, height, false);
    renderer.render(scene, camera);
    art.classList.add('is-rendered');
    rotate.hidden = false;
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (!motion.matches || drag || event.button !== 0) return;

    canvas.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    pitch = targetPitch = group.rotation.x;
    yaw = targetYaw = group.rotation.y;
    art.classList.add('is-dragging');
  });

  canvas.addEventListener('pointermove', (event) => {
    if (drag) {
      if (drag.id !== event.pointerId) return;

      targetPitch = THREE.MathUtils.clamp(pitch + (event.clientY - drag.y) * .008, -.65, .65);
      targetYaw = THREE.MathUtils.clamp(yaw + (event.clientX - drag.x) * .008, -.85, .85);
    } else {
      if (event.pointerType !== 'mouse') return;

      const { left, top, width, height } = canvas.getBoundingClientRect();
      targetPitch = pitch + ((event.clientY - top) / height - .5) * .24;
      targetYaw = yaw + ((event.clientX - left) / width - .5) * .3;
    }
    requestRender();
  });

  function endDrag(event) {
    if (drag?.id !== event.pointerId) return;

    drag = null;
    pitch = targetPitch;
    yaw = targetYaw;
    art.classList.remove('is-dragging');
  }

  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, endDrag);
  }

  canvas.addEventListener('pointerleave', () => {
    if (drag) return;

    targetPitch = pitch;
    targetYaw = yaw;
    requestRender();
  });

  rotate.addEventListener('click', () => {
    viewIndex = (viewIndex + 1) % views.length;
    [pitch, yaw] = views[viewIndex];
    targetPitch = pitch;
    targetYaw = yaw;
    requestRender();
  });

  for (const card of document.querySelectorAll('.tool-card')) {
    card.addEventListener('pointerenter', (event) => {
      if (event.pointerType !== 'mouse') return;

      hoverTool = card.dataset.tool;
      requestRender();
    });
    card.addEventListener('pointerleave', () => {
      hoverTool = null;
      requestRender();
    });
    card.addEventListener('focus', () => {
      focusTool = card.dataset.tool;
      requestRender();
    });
    card.addEventListener('blur', () => {
      focusTool = null;
      requestRender();
    });
  }

  function showFallback() {
    cancelAnimationFrame(frame);
    frame = 0;
    lastTime = 0;
    drag = null;
    art.classList.remove('is-rendered', 'is-dragging');
    rotate.hidden = true;
  }

  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    available = false;
    showFallback();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    available = true;
    resize();
  });
  motion.addEventListener('change', () => {
    if (motion.matches) resize();
    else showFallback();
  });

  new ResizeObserver(resize).observe(art);
  resize();
}

async function startScene() {
  motion.removeEventListener('change', startScene);
  try {
    const context = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' });
    if (!context) return;

    const THREE = await import('./vendor/three.module.min.js');
    initializeScene(THREE, context);
  } catch {
    // The static illustration and tool links work without WebGL.
  }
}

if (motion.matches) startScene();
else motion.addEventListener('change', startScene);
