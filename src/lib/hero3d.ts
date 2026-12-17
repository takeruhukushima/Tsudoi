// MAGI
// Blender で作った GLB を素の Three.js で表示する。hotspot_* という名前のオブジェクトを Raycaster で拾い、
// config/hero.ts の対応表から行き先を引く（モデルを作り直さなくても行き先は変えられる）。
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Hotspot } from '../config/hero';

export interface DioramaOptions {
  glb: string;
  hotspots: Hotspot[];
  camera: { position: [number, number, number]; target: [number, number, number]; zoom: number };
  onHover: (h: Hotspot | null, screen: { x: number; y: number } | null) => void;
  onNavigate: (h: Hotspot) => void;
}

export function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

export async function mountDiorama(container: HTMLElement, opts: DioramaOptions): Promise<() => void> {
  const gltf = await new GLTFLoader().loadAsync(opts.glb);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.add(gltf.scene);

  // 夕方の自然光（窓側の斜光）とランプが半々。発光（ネオン）は使わない
  const hasLights = gltf.scene.getObjectsByProperty('isLight', true).length > 0;
  if (!hasLights) {
    scene.add(new THREE.HemisphereLight(0xffe2c4, 0x2a2018, 0.9));
    const sun = new THREE.DirectionalLight(0xffb37a, 1.6);
    sun.position.set(-6, 7, 4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    scene.add(sun);
    const lampObj = gltf.scene.getObjectByName('lamp_bulb');
    const lamp = new THREE.PointLight(0xffc27a, 6, 8, 1.6);
    if (lampObj) lampObj.getWorldPosition(lamp.position);
    else lamp.position.set(-1.5, 2.6, 0.5);
    scene.add(lamp);
  }
  gltf.scene.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });

  // カメラ：GLB に正投影カメラがあればそれ、無ければ設定値からアイソメトリック
  let camera: THREE.OrthographicCamera;
  const glbCam = gltf.cameras.find((c) => (c as THREE.OrthographicCamera).isOrthographicCamera) as THREE.OrthographicCamera | undefined;
  const box = new THREE.Box3().setFromObject(gltf.scene);
  const size = box.getSize(new THREE.Vector3()).length();
  if (glbCam) camera = glbCam;
  else {
    camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
    camera.position.set(...opts.camera.position);
    camera.lookAt(new THREE.Vector3(...opts.camera.target));
  }
  const frustum = glbCam ? (glbCam.top - glbCam.bottom) / 2 : (size / 2.6) / opts.camera.zoom;

  const resize = () => {
    const w = container.clientWidth;
    const h = container.clientHeight;
    renderer.setSize(w, h, false);
    const a = w / h;
    camera.left = -frustum * a;
    camera.right = frustum * a;
    camera.top = frustum;
    camera.bottom = -frustum;
    camera.updateProjectionMatrix();
    render();
  };

  // ホットスポット
  const byName = new Map(opts.hotspots.map((h) => [h.id, h]));
  const targets: THREE.Object3D[] = [];
  gltf.scene.traverse((o) => {
    if (byName.has(o.name)) targets.push(o);
  });
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let hovered: THREE.Object3D | null = null;
  let tappedOnce: THREE.Object3D | null = null;

  const hotspotOf = (o: THREE.Object3D | null): THREE.Object3D | null => {
    while (o) {
      if (byName.has(o.name)) return o;
      o = o.parent;
    }
    return null;
  };

  const pick = (ev: PointerEvent): THREE.Object3D | null => {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(targets, true)[0];
    return hit ? hotspotOf(hit.object) : null;
  };

  const screenOf = (o: THREE.Object3D) => {
    const c = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()).project(camera);
    return { x: ((c.x + 1) / 2) * 100, y: ((1 - c.y) / 2) * 100 };
  };

  const setHover = (o: THREE.Object3D | null) => {
    if (hovered === o) return;
    if (hovered) hovered.scale.multiplyScalar(1 / 1.06);
    hovered = o;
    if (o) o.scale.multiplyScalar(1.06);
    renderer.domElement.style.cursor = o ? 'pointer' : '';
    opts.onHover(o ? byName.get(o.name)! : null, o ? screenOf(o) : null);
    render();
  };

  const onMove = (ev: PointerEvent) => {
    if (ev.pointerType === 'touch') return;
    setHover(pick(ev));
  };
  const onUp = (ev: PointerEvent) => {
    const o = pick(ev);
    if (!o) {
      tappedOnce = null;
      setHover(null);
      return;
    }
    if (ev.pointerType === 'touch' && tappedOnce !== o) {
      tappedOnce = o;
      setHover(o);
      return;
    }
    opts.onNavigate(byName.get(o.name)!);
  };
  renderer.domElement.addEventListener('pointermove', onMove);
  renderer.domElement.addEventListener('pointerup', onUp);
  renderer.domElement.addEventListener('pointerleave', () => setHover(null));

  // 蝶だけゆっくり揺らす。画面外・reduced-motion では止める
  const butterfly = gltf.scene.getObjectByName('hotspot_butterfly');
  const baseY = butterfly?.position.y ?? 0;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let visible = true;
  let raf = 0;
  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible) loop();
  });
  io.observe(container);
  const clock = new THREE.Clock();
  function render() {
    renderer.render(scene, camera);
  }
  function loop() {
    cancelAnimationFrame(raf);
    if (!visible || reduce || !butterfly) return render();
    const t = clock.getElapsedTime();
    butterfly.position.y = baseY + Math.sin(t * 1.4) * 0.04;
    butterfly.rotation.z = Math.sin(t * 6) * 0.15;
    render();
    raf = requestAnimationFrame(loop);
  }

  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();
  loop();

  return () => {
    cancelAnimationFrame(raf);
    ro.disconnect();
    io.disconnect();
    renderer.dispose();
    renderer.domElement.remove();
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      for (const mat of mats) {
        for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
        mat.dispose();
      }
    });
  };
}
// /MAGI
