// Offline conversion of the game's existing Meshy copies. No source GLBs are altered.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { DEBRIS_MODELS } from '../src/debris-field.js';

const directory = new URL('../public/assets/meshy-debris/', import.meta.url);
mkdirSync(new URL('lod/',directory), {recursive:true});
for (const spec of DEBRIS_MODELS) {
  const glb = readFileSync(new URL(spec.path,directory));
  const jsonLength = glb.readUInt32LE(12), json = JSON.parse(glb.toString('utf8',20,20+jsonLength));
  const binaryStart = 20 + jsonLength + 8;
  const primitive = json.meshes[0].primitives[0];
  function accessor(index) {
    const a = json.accessors[index], view = json.bufferViews[a.bufferView];
    const components = ({SCALAR:1,VEC2:2,VEC3:3})[a.type], size = ({5125:4,5126:4})[a.componentType];
    if (!components || !size || view.byteStride || a.sparse) throw Error(`Unsupported accessor in ${spec.key}`);
    const offset=binaryStart+(view.byteOffset||0)+(a.byteOffset||0), result=[];
    for(let i=0;i<a.count*components;i++) result.push(a.componentType===5126?glb.readFloatLE(offset+i*size):glb.readUInt32LE(offset+i*size));
    return result;
  }
  const pos=accessor(primitive.attributes.POSITION), normal=accessor(primitive.attributes.NORMAL), uv=accessor(primitive.attributes.TEXCOORD_0), indices=accessor(primitive.indices);
  const min=[Infinity,Infinity,Infinity], max=[-Infinity,-Infinity,-Infinity];
  for(let i=0;i<pos.length;i+=3) for(let d=0;d<3;d++){min[d]=Math.min(min[d],pos[i+d]);max[d]=Math.max(max[d],pos[i+d]);}
  const extent=Math.max(...max.map((v,i)=>v-min[i]));
  function cluster(divisions) {
    const map=new Map(), mapping=new Uint32Array(pos.length/3), representatives=[];
    for(let i=0;i<mapping.length;i++) {
      const xyz=[0,1,2].map(d=>Math.floor((pos[i*3+d]-min[d])/extent*divisions));
      // Separate texture islands and hard-facing surfaces to retain surface detail.
      const key=[...xyz,Math.floor(uv[i*2]*12),Math.floor(uv[i*2+1]*12),...([0,1,2].map(d=>Math.round(normal[i*3+d]*2)))].join(',');
      let n=map.get(key); if(n===undefined){n=representatives.length;map.set(key,n);representatives.push(i);} mapping[i]=n;
    }
    const faces=[];
    for(let i=0;i<indices.length;i+=3){const a=mapping[indices[i]],b=mapping[indices[i+1]],c=mapping[indices[i+2]];if(a!==b&&b!==c&&c!==a)faces.push(a,b,c);}
    return {representatives,faces};
  }
  let result=cluster(12);
  // Keep the most detailed result under roughly half the original triangles.
  for(const divisions of [16,20,24,28,32,40,48]) { const next=cluster(divisions); if(next.faces.length > indices.length*.55) break; result=next; }
  const count=result.representatives.length, bytes=8+count*32+result.faces.length*4, out=Buffer.alloc(bytes);
  out.writeUInt32LE(count,0);out.writeUInt32LE(result.faces.length,4);let offset=8;
  for (const [source,components] of [[pos,3],[normal,3],[uv,2]]) for(const index of result.representatives) for(let d=0;d<components;d++){out.writeFloatLE(source[index*components+d],offset);offset+=4;}
  for(const index of result.faces){out.writeUInt32LE(index,offset);offset+=4;}
  writeFileSync(new URL(`lod/${spec.key}.bin`,directory),out);
  console.log(`${spec.key}: ${indices.length/3} -> ${result.faces.length/3} triangles, ${bytes} bytes`);
}
