import { describe, expect, it } from 'vitest';
import * as T from 'three';
import { kindOfModel, readModel } from '../../src/engine/models';

const file = (text: string) => new Blob([text]), bytes = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;
const OBJ = '# cubo\no Peça\nv 0 0 0\nv 4 0 0\nv 0 2 0\nf 1 2 3\n';
const STL = 'solid x\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid x\n';
const PLY = 'ply\nformat ascii 1.0\nelement vertex 3\nproperty float x\nproperty float y\nproperty float z\nelement face 1\nproperty list uchar int vertex_indices\nend_header\n0 0 0\n1 0 0\n0 1 0\n3 0 1 2\n';
const BVH = `HIERARCHY
ROOT Hips
{
  OFFSET 0 0 0
  CHANNELS 6 Xposition Yposition Zposition Zrotation Xrotation Yrotation
  JOINT Chest
  {
    OFFSET 0 10 0
    CHANNELS 3 Zrotation Xrotation Yrotation
    End Site
    {
      OFFSET 0 10 0
    }
  }
}
MOTION
Frames: 3
Frame Time: 0.1
0 0 0 0 0 0 0 0 0
0 0 0 0 0 0 45 0 0
0 0 0 0 0 0 90 0 0
`;

describe('modelos 3D', () => {
  it('reconhece o formato pelo conteúdo', () => {
    expect([OBJ, STL, PLY, BVH, '; FBX 7.4.0 project file\nFBXHeaderExtension: {}', 'glTF....'].map(t => kindOfModel(bytes(t)))).toEqual(['obj', 'stl', 'ply', 'bvh', 'fbx', 'glb']);
    expect(['', 'olá', '<html>', '{"asset":{}}'].map(t => kindOfModel(bytes(t)))).toEqual([null, null, null, null]);
  });
  it.each([['OBJ', OBJ], ['STL', STL], ['PLY', PLY], ['BVH', BVH]])('%s entra centralizado e do mesmo tamanho', async (_, text) => {
    const { object } = await readModel(file(text)), box = new T.Box3().setFromObject(object, true), size = box.getSize(new T.Vector3());
    expect(Math.max(size.x, size.y, size.z)).toBeCloseTo(2, 3);
    expect(box.getCenter(new T.Vector3()).length()).toBeLessThan(1e-3);
  });
  it('a captura de movimento move o boneco', async () => {
    const { object, clips } = await readModel(file(BVH)), mixer = new T.AnimationMixer(object), chest = object.getObjectByName('Chest')!;
    mixer.clipAction(clips[0]).play();
    mixer.setTime(0); const before = chest.quaternion.clone();
    mixer.setTime(0.1);
    expect(before.angleTo(chest.quaternion) * 180 / Math.PI).toBeCloseTo(45, 0);
  });
  it('recusa o que não é modelo e o que está vazio', async () => {
    await expect(readModel(file('nada'))).rejects.toThrow('não reconheci');
    await expect(readModel(file('solid x\nfacet normal\nendsolid x'))).rejects.toThrow();
  });
});
