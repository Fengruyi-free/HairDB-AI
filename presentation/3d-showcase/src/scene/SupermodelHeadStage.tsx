import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export interface DyeSimulationState {
  mainColorGrams: number;
  ashCorrectorGrams: number;
  peroxideVol: 3 | 6 | 9 | 12;
  hasBlackDyeHistory: boolean;
}

interface StageProps {
  targetAngleDeg: number;
  targetElevation: number;
  targetDistance: number;
  dyeProgress: number;
  scanRingOpacity: number;
  dyeState: DyeSimulationState;
  guardrailRed: boolean;
  reducedMotion: boolean;
  onCameraAngleChange?: (deg: number) => void;
}

type StageStatus = 'loading' | 'ready' | 'unavailable';
const modelPath = './models/salon-portrait.glb';
const maskPath = './models/salon-scalp-mask.png';
const bronze = new THREE.Color('#9a6338');
const guardRed = new THREE.Color('#b62828');
const warmBrown = new THREE.Color('#925a3d');
const coolBrown = new THREE.Color('#735442');

function getDyeColor(result: THREE.Color, state: DyeSimulationState) {
  const ash = THREE.MathUtils.clamp(state.ashCorrectorGrams / 20, 0, 1);
  const pigment = THREE.MathUtils.clamp((state.mainColorGrams - 20) / 40, 0, 1);
  const lift = { 3: 0.80, 6: 1, 9: 1.22, 12: 1.35 }[state.peroxideVol];
  result.copy(warmBrown).lerp(coolBrown, ash).multiplyScalar(lift * (1.15 - pigment * 0.3));
}

function createDyeMaterial(
  material: THREE.MeshStandardMaterial,
  uniforms: { color: { value: THREE.Color }; progress: { value: number }; sway: { value: THREE.Vector2 } },
  scalpMask?: THREE.Texture,
) {
  const isScalp = Boolean(scalpMask);
  if (!isScalp) {
    material.transparent = false;
    material.depthWrite = true;
    material.alphaTest = 0.33;
    material.alphaToCoverage = true;
    material.roughness = 0.83;
  }

  material.customProgramCacheKey = () => isScalp ? 'salon-scalp-dye' : 'salon-hair-dye';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.salonTint = uniforms.color;
    shader.uniforms.salonDye = uniforms.progress;
    shader.uniforms.salonSway = uniforms.sway;
    if (scalpMask) shader.uniforms.salonScalpMask = { value: scalpMask };

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `
        #include <common>
        uniform vec2 salonSway;
        varying float salonLength;
      `)
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        salonLength = clamp((1.73 - position.y) / .39, 0., 1.);
        ${isScalp ? '' : `
        float flex = pow(salonLength, 2.4);
        transformed.xz += salonSway * flex;
        `}
      `);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `
        #include <common>
        uniform vec3 salonTint;
        uniform float salonDye;
        varying float salonLength;
        ${isScalp ? 'uniform sampler2D salonScalpMask;' : ''}
      `)
      .replace('#include <map_fragment>', `
        #include <map_fragment>
        #ifdef USE_MAP
          float area = ${isScalp
            ? 'texture2D(salonScalpMask, vMapUv).r'
            : '(1. - step(vMapUv.x, .072) * step(vMapUv.y, .212)) * (1. - step(.945, vMapUv.x) * step(.625, vMapUv.y) * step(vMapUv.y, .835))'};
          float wave = salonDye * 1.14;
          float coverage = smoothstep(salonLength - .12, salonLength + .06, wave)
            * smoothstep(0., .16, salonDye) * area;
          float luminance = dot(diffuseColor.rgb, vec3(.2126, .7152, .0722));
          float strands = clamp(pow(luminance * 15., .52), .31, 1.22);
          vec3 dye = salonTint * strands;
          diffuseColor.rgb = mix(diffuseColor.rgb, dye, coverage);
        #endif
      `);
  };
}

function disposePortrait(root: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const skeletons = new Set<THREE.Skeleton>();
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    geometries.add(object.geometry);
    if (object instanceof THREE.SkinnedMesh) skeletons.add(object.skeleton);
    for (const mat of Array.isArray(object.material) ? object.material : [object.material]) {
      materials.add(mat);
      for (const value of Object.values(mat)) {
        if (value instanceof THREE.Texture) textures.add(value);
      }
    }
  });
  for (const skeleton of skeletons) skeleton.dispose();
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
  for (const texture of textures) texture.dispose();
}

function mountPortrait(
  container: HTMLDivElement,
  live: () => StageProps,
  onStatus: (status: StageStatus) => void,
) {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch {
    onStatus('unavailable');
    return () => {};
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.94;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const canvas = renderer.domElement;
  canvas.style.cursor = 'grab';
  canvas.style.touchAction = 'pan-y';
  container.replaceChildren(canvas);
  onStatus('loading');

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 30);
  scene.add(new THREE.HemisphereLight(0xfff7ef, 0xc2a995, 1.05));
  const addLight = (color: number, intensity: number, x: number, y: number, z: number) => {
    const light = new THREE.DirectionalLight(color, intensity);
    light.position.set(x, y, z);
    scene.add(light);
  };
  addLight(0xfff3e7, 2.1, -2.7, 2.5, 3.4);
  addLight(0xfff7eb, 0.85, 2.6, 1.2, 2.3);
  addLight(0xffe5cd, 1.65, 1.7, 2.8, -3.0);

  const group = new THREE.Group();
  scene.add(group);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.75, 0.0035, 10, 112),
    new THREE.MeshBasicMaterial({ color: bronze, transparent: true, opacity: 0, depthWrite: false }),
  );
  ring.position.y = 0.23;
  ring.rotation.x = Math.PI / 2 - 0.12;
  scene.add(ring);

  const initial = live();
  const tint = new THREE.Color();
  const dyeGoal = new THREE.Color();
  getDyeColor(tint, initial.dyeState);
  const uniforms = {
    color: { value: tint },
    progress: { value: initial.dyeProgress },
    sway: { value: new THREE.Vector2() },
  };
  let disposed = false;
  let portrait: THREE.Group | undefined;
  let mask: THREE.Texture | undefined;
  let mixer: THREE.AnimationMixer | undefined;
  let face: THREE.Mesh | undefined;
  const loader = new GLTFLoader();
  let loadedScene: THREE.Group | undefined;
  let assetsFailed = false;

  const finishPortrait = async () => {
    try {
      const gltfTask = loader.loadAsync(modelPath).then((asset) => {
        if (disposed || assetsFailed) disposePortrait(asset.scene);
        else loadedScene = asset.scene;
        return asset;
      });
      const maskTask = new THREE.TextureLoader().loadAsync(maskPath).then((texture) => {
        if (disposed || assetsFailed) texture.dispose();
        else mask = texture;
        return texture;
      });
      const [gltf, scalpMask] = await Promise.all([gltfTask, maskTask]);
      if (disposed) return;

      scalpMask.flipY = false;
      scalpMask.colorSpace = THREE.NoColorSpace;
      scalpMask.needsUpdate = true;
      const skin = gltf.scene.getObjectByName('Body');
      const hair = gltf.scene.getObjectByName('Hair');
      if (!(skin instanceof THREE.Mesh) || !(hair instanceof THREE.Mesh)
          || !(skin.material instanceof THREE.MeshStandardMaterial)
          || !(hair.material instanceof THREE.MeshStandardMaterial)) {
        throw new Error('Portrait is missing its face or hair material');
      }
      createDyeMaterial(skin.material, uniforms, scalpMask);
      createDyeMaterial(hair.material, uniforms);
      face = skin;
      portrait = gltf.scene;
      portrait.scale.setScalar(3.08);
      portrait.position.set(0, -1.51 * portrait.scale.x, 0.075 * portrait.scale.x);
      group.add(portrait);
      const idle = gltf.animations.find((clip) => clip.name === 'Idle');
      if (idle) {
        mixer = new THREE.AnimationMixer(portrait);
        mixer.clipAction(idle).play();
        mixer.setTime(0.25);
      }
      onStatus('ready');
    } catch (error) {
      assetsFailed = true;
      if (loadedScene && !portrait) {
        disposePortrait(loadedScene);
        loadedScene = undefined;
      }
      if (mask && !portrait) {
        mask.dispose();
        mask = undefined;
      }
      if (!disposed) {
        console.error('HairDB portrait could not load', error);
        onStatus('unavailable');
      }
    }
  };
  void finishPortrait();

  let portraitDistanceScale = 1;
  const resize = () => {
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h;
    portraitDistanceScale = Math.max(1, 0.64 / camera.aspect);
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  const sizes = new ResizeObserver(resize);
  sizes.observe(container);
  resize();

  let pointer: number | undefined;
  let lastX = 0;
  let lastY = 0;
  let releaseAt = 0;
  let orbitOffset = 0;
  let heightOffset = 0;
  const pointerDown = (event: PointerEvent) => {
    if (pointer !== undefined || event.button !== 0) return;
    pointer = event.pointerId;
    lastX = event.clientX;
    lastY = event.clientY;
    canvas.style.cursor = 'grabbing';
    canvas.setPointerCapture(event.pointerId);
  };
  const pointerMove = (event: PointerEvent) => {
    if (event.pointerId !== pointer) return;
    orbitOffset -= (event.clientX - lastX) * 0.38;
    heightOffset = THREE.MathUtils.clamp(heightOffset + (event.clientY - lastY) * 0.002, -0.22, 0.28);
    lastX = event.clientX;
    lastY = event.clientY;
  };
  const pointerUp = (event: PointerEvent) => {
    if (event.pointerId !== pointer) return;
    pointer = undefined;
    releaseAt = performance.now();
    canvas.style.cursor = 'grab';
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  };
  canvas.addEventListener('pointerdown', pointerDown);
  canvas.addEventListener('pointermove', pointerMove);
  canvas.addEventListener('pointerup', pointerUp);
  canvas.addEventListener('pointercancel', pointerUp);
  canvas.addEventListener('lostpointercapture', pointerUp);

  const aim = new THREE.Vector3(0, 0.02, 0);
  let angle = initial.targetAngleDeg;
  let lastTarget = angle;
  let elevation = initial.targetElevation;
  let distance = initial.targetDistance;
  let lastFrame = performance.now();
  let elapsed = 0;
  let frame = 0;
  let reportedAngle = -1;

  const animate = (now: number) => {
    frame = requestAnimationFrame(animate);
    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
    lastFrame = now;
    const state = live();
    if (Math.abs(lastTarget - state.targetAngleDeg) > 0.5) {
      releaseAt = 0;
      lastTarget = state.targetAngleDeg;
    }
    if (pointer === undefined && now - releaseAt > 2400) {
      const decay = Math.exp(-3.2 * dt);
      orbitOffset *= decay;
      heightOffset *= decay;
    }

    const eased = (speed: number) => state.reducedMotion ? 1 : 1 - Math.exp(-speed * dt);
    const delta = (state.targetAngleDeg + orbitOffset - angle) * eased(6.1);
    angle += delta;
    elevation += (state.targetElevation + heightOffset - elevation) * eased(5.6);
    distance += (state.targetDistance - distance) * eased(5.6);
    if (!state.reducedMotion) {
      elapsed += dt;
      mixer?.update(dt * 0.7);
    }

    // A blocked recipe holds the current preview and flags the scan ring.
    if (!state.guardrailRed) {
      getDyeColor(dyeGoal, state.dyeState);
      uniforms.color.value.lerp(dyeGoal, eased(5.5));
      uniforms.progress.value += (state.dyeProgress - uniforms.progress.value) * eased(4.2);
    }
    uniforms.sway.value.set(
      state.reducedMotion ? 0 : Math.sin(elapsed * 1.4) * .0011 - THREE.MathUtils.clamp(delta / dt, -260, 260) * .000010,
      state.reducedMotion ? 0 : Math.cos(elapsed) * .0008,
    );

    if (face?.morphTargetDictionary && face.morphTargetInfluences && !state.reducedMotion) {
      const phase = elapsed % 6.3;
      const blink = phase > 6.13 ? Math.sin((phase - 6.13) / 0.17 * Math.PI) * .74 : 0;
      for (const name of ['eyeBlinkLeft', 'eyeBlinkRight']) {
        const index = face.morphTargetDictionary[name];
        if (index !== undefined) face.morphTargetInfluences[index] = blink;
      }
    }

    const opacity = state.guardrailRed ? .84 : state.scanRingOpacity * .32;
    ring.material.color.lerp(state.guardrailRed ? guardRed : bronze, eased(10));
    ring.material.opacity += (opacity - ring.material.opacity) * eased(6.7);

    const azimuth = THREE.MathUtils.degToRad(angle);
    const radius = (distance + .40) * portraitDistanceScale;
    camera.position.set(Math.sin(azimuth) * radius, .19 + elevation, Math.cos(azimuth) * radius);
    camera.lookAt(aim);
    renderer.render(scene, camera);

    const degrees = ((Math.round(angle) % 360) + 360) % 360;
    if (degrees !== reportedAngle) {
      reportedAngle = degrees;
      state.onCameraAngleChange?.(degrees);
    }
  };
  frame = requestAnimationFrame(animate);

  return () => {
    disposed = true;
    cancelAnimationFrame(frame);
    sizes.disconnect();
    canvas.removeEventListener('pointerdown', pointerDown);
    canvas.removeEventListener('pointermove', pointerMove);
    canvas.removeEventListener('pointerup', pointerUp);
    canvas.removeEventListener('pointercancel', pointerUp);
    canvas.removeEventListener('lostpointercapture', pointerUp);
    if (portrait && mixer) {
      mixer.stopAllAction();
      mixer.uncacheRoot(portrait);
    }
    if (loadedScene) disposePortrait(loadedScene);
    mask?.dispose();
    ring.geometry.dispose();
    ring.material.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  };
}

export function SupermodelHeadStage(props: StageProps) {
  const ref = useRef<HTMLDivElement>(null);
  const live = useRef(props);
  live.current = props;
  const [status, setStatus] = useState<StageStatus>('loading');

  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    let stop: (() => void) | undefined;
    const visibility = new ResizeObserver(() => {
      if (host.clientWidth && host.clientHeight) {
        stop ??= mountPortrait(host, () => live.current, setStatus);
      } else if (stop) {
        stop();
        stop = undefined;
      }
    });
    visibility.observe(host);
    return () => {
      visibility.disconnect();
      stop?.();
    };
  }, []);

  return (
    <div className="relative h-full w-full select-none overflow-hidden" aria-busy={status === 'loading'}>
      <div ref={ref} className="h-full w-full" aria-label="3D 人物与发色互动舞台" />
      {status !== 'ready' && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6 text-center">
          <span className="text-sm text-[#5E554B]">
            {status === 'loading' ? '正在加载 3D 人物…' : '暂时无法显示 3D 人物'}
          </span>
        </div>
      )}
    </div>
  );
}
