// Modelos 3D de fora. Só vale o que está dentro do próprio arquivo: nada é buscado em outro lugar.
import * as T from 'three';

export interface Model { object: T.Group; clips: T.AnimationClip[] }
const NAME_FROM = { glb: [0x67, 0x6c, 0x54, 0x46], ply: [0x70, 0x6c, 0x79] };
/** Imagem de um ponto branco, no lugar de texturas que ficaram fora do arquivo. */
const BLANK = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==';
type Kind = 'glb' | 'fbx' | 'obj' | 'stl' | 'ply' | 'bvh';

/** O formato é visto pelo conteúdo, não pelo nome: o arquivo guardado no projeto não tem extensão. */
export function kindOfModel(data: ArrayBuffer): Kind | null {
  const bytes = new Uint8Array(data), head = new TextDecoder('latin1').decode(bytes.subarray(0, 4096));
  const starts = (sign: number[]) => sign.every((b, i) => bytes[i] === b);
  if (starts(NAME_FROM.glb)) return 'glb';
  if (starts(NAME_FROM.ply)) return 'ply';
  if (head.startsWith('Kaydara FBX Binary') || /^\s*;\s*FBX/.test(head) || /FBXHeaderExtension/.test(head)) return 'fbx';
  if (/^\s*HIERARCHY/.test(head)) return 'bvh';
  // Um STL binário diz quantos triângulos tem, e o tamanho do arquivo tem de bater.
  if (bytes.length >= 84 && bytes.length === 84 + new DataView(data).getUint32(80, true) * 50) return 'stl';
  if (/^\s*solid\b/.test(head) && /facet\s+normal/.test(head)) return 'stl';
  if (/^\s*(#.*|mtllib .*|o .*|g .*|v\s+[-\d.])/m.test(head) && /^\s*v\s+[-+\d.eE]+\s+[-+\d.eE]+\s+[-+\d.eE]+/m.test(new TextDecoder('latin1').decode(bytes.subarray(0, 65536)))) return 'obj';
  return null;
}

export async function readModel(file: Blob): Promise<Model> {
  const data = await file.arrayBuffer(), kind = kindOfModel(data), text = () => new TextDecoder().decode(data);
  if (!kind) throw new Error('não reconheci este modelo 3D; use GLB, FBX, OBJ, STL, PLY ou BVH');
  const manager = new T.LoadingManager();
  manager.setURLModifier(url => {
    if (/^(blob|data):/.test(url)) return url;
    if (kind === 'glb') throw new Error('o modelo usa arquivos de fora; exporte como .glb');
    return BLANK;
  });
  switch (kind) {
    case 'glb': { const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js'); const { scene, animations } = await new GLTFLoader(manager).parseAsync(data, ''); return fitted(scene, animations); }
    case 'fbx': { const { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader.js'); const scene = new FBXLoader(manager).parse(data, ''); return fitted(scene, scene.animations); }
    case 'obj': { const { OBJLoader } = await import('three/examples/jsm/loaders/OBJLoader.js'); const scene = new OBJLoader(manager).parse(text()); scene.traverse(o => { if (o instanceof T.Mesh) o.material = clay(); }); return fitted(scene, []); }
    case 'stl': { const { STLLoader } = await import('three/examples/jsm/loaders/STLLoader.js'); return fitted(new T.Mesh(new STLLoader(manager).parse(data), clay()).rotateX(-Math.PI / 2), []); }
    case 'ply': { const { PLYLoader } = await import('three/examples/jsm/loaders/PLYLoader.js'); const shape = new PLYLoader(manager).parse(data); if (!shape.getAttribute('normal')) shape.computeVertexNormals(); const m = clay(); m.vertexColors = shape.hasAttribute('color'); return fitted(new T.Mesh(shape, m), []); }
    case 'bvh': { const { BVHLoader } = await import('three/examples/jsm/loaders/BVHLoader.js'); const { skeleton, clip } = new BVHLoader(manager).parse(text()); clip.name ||= 'BVH'; return fitted(mannequin(skeleton.bones), [clip]); }
  }
}
export const checkModel = async (file: Blob) => { await readModel(file); };

const clay = () => new T.MeshStandardMaterial({ color: '#c9ccd3', roughness: 0.55, metalness: 0.1 });

/** Captura de movimento só traz ossos: aqui eles ganham corpo para aparecer na cena. */
function mannequin(bones: T.Bone[]) {
  const root = new T.Group(), skin = clay(), joint = new T.MeshStandardMaterial({ color: '#ffb224', roughness: 0.4 });
  root.add(bones[0]);
  root.updateMatrixWorld(true);
  const lengths = bones.map(b => b.position.length()).filter(x => x > 0), usual = lengths.sort((a, b) => a - b)[lengths.length >> 1] || 1;
  for (const bone of bones) {
    const ball = new T.Mesh(new T.SphereGeometry(usual * 0.16, 14, 10), joint);
    for (const child of bone.children.filter(c => c instanceof T.Bone)) {
      const long = child.position.length();
      if (long < usual * 0.05) continue;
      const limb = new T.Mesh(new T.CapsuleGeometry(usual * 0.13, long * 0.8, 6, 14), skin);
      limb.position.copy(child.position).multiplyScalar(0.5);
      limb.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), child.position.clone().normalize());
      bone.add(limb);
    }
    bone.add(ball);
  }
  return root;
}

/** Centraliza e ajusta o tamanho, para todo modelo entrar do mesmo jeito na cena. */
function fitted(scene: T.Object3D, clips: T.AnimationClip[]): Model {
  scene.updateMatrixWorld(true);
  if (clips.length) { const mixer = new T.AnimationMixer(scene); mixer.clipAction(clips[0]).play(); mixer.setTime(0); scene.updateMatrixWorld(true); }
  const box = new T.Box3().setFromObject(scene, true), size = box.getSize(new T.Vector3()), k = 2 / (Math.max(size.x, size.y, size.z) || 1);
  if (box.isEmpty()) throw new Error('este modelo 3D está vazio');
  // Um suporte à parte: a animação pode mexer na raiz do modelo sem desfazer o ajuste.
  const holder = new T.Group(), object = new T.Group();
  holder.position.copy(box.getCenter(new T.Vector3())).multiplyScalar(-k); holder.scale.setScalar(k);
  scene.traverse(o => { if (o instanceof T.Mesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; } });
  holder.add(scene); object.add(holder);
  return { object, clips };
}
