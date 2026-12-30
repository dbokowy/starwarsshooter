// Optimize the user's local GLB without changing the source or installing tools.
const fs = require('fs');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const path = require('path');
const input = path.join(process.env.USERPROFILE, 'Downloads', 'Meshy_AI_CruiserFieryEmbersRetexture_20261230_texture.glb');
const output = path.join('public', 'assets', 'meshy-debris', 'cruiser-fiery-embers.glb');
const buffer = fs.readFileSync(input), length = buffer.readUInt32LE(12);
const doc = JSON.parse(buffer.subarray(20, 20 + length));
const bin = 20 + length + 8, primitive = doc.meshes[0].primitives[0];
function accessor(index) {
  const a = doc.accessors[index], v = doc.bufferViews[a.bufferView];
  if (a.componentType !== 5126 && a.componentType !== 5125) throw Error('Unexpected GLB accessor');
  const components = { SCALAR: 1, VEC2: 2, VEC3: 3 }[a.type];
  const start = buffer.byteOffset + bin + (v.byteOffset || 0) + (a.byteOffset || 0);
  return new (a.componentType === 5126 ? Float32Array : Uint32Array)(buffer.buffer, start, a.count * components);
}
const pos = accessor(primitive.attributes.POSITION), normal = accessor(primitive.attributes.NORMAL), uv = accessor(primitive.attributes.TEXCOORD_0), faces = accessor(primitive.indices);
const bounds = doc.accessors[primitive.attributes.POSITION], extent = bounds.max.map((v, i) => v - bounds.min[i]);
const maximum = Math.max(...extent), thin = extent.indexOf(Math.min(...extent)), grid = 42;
const keys = new Map(), mapping = new Uint32Array(pos.length / 3), sums = [], counts = [];
for (let i = 0; i < mapping.length; i++) {
  let key = 0;
  for (let k = 0; k < 3; k++) key |= Math.max(0, Math.min(grid - 1, Math.floor((pos[i*3+k] - bounds.min[k]) / maximum * grid))) << (k * 7);
  for (let k = 0; k < 2; k++) key |= Math.max(0, Math.min(15, Math.floor(uv[i*2+k] * 16))) << (21 + k * 4);
  if (normal[i*3+thin] > 0) key |= 1 << 29;
  let group = keys.get(key);
  if (group === undefined) { group = sums.length; keys.set(key, group); sums.push(new Float64Array(8)); counts.push(0); }
  mapping[i] = group; counts[group]++;
  const s = sums[group];
  for (let k=0;k<3;k++) { s[k] += pos[i*3+k]; s[k+3] += normal[i*3+k]; }
  for (let k=0;k<2;k++) s[k+6] += uv[i*2+k];
}
const seen = new Set(), triangles = [], used = new Set();
for (let i=0;i<faces.length;i+=3) {
  const a=mapping[faces[i]], b=mapping[faces[i+1]], c=mapping[faces[i+2]];
  if (a===b || a===c || b===c) continue;
  const sorted=[a,b,c].sort((x,y)=>x-y), key=sorted.join(',');
  if (seen.has(key)) continue;
  seen.add(key); triangles.push(a,b,c); used.add(a); used.add(b); used.add(c);
}
const ordered = [...used].sort((a,b)=>a-b), remap = new Uint32Array(sums.length);
const outPos=new Float32Array(ordered.length*3), outNormal=new Float32Array(ordered.length*3), outUv=new Float32Array(ordered.length*2);
const min=[Infinity,Infinity,Infinity], max=[-Infinity,-Infinity,-Infinity];
ordered.forEach((g,i)=>{
  remap[g]=i; const s=sums[g], count=counts[g];
  const magnitude=Math.hypot(s[3],s[4],s[5]);
  for(let k=0;k<3;k++) { outPos[i*3+k]=s[k]/count; outNormal[i*3+k]=magnitude>1e-8?s[k+3]/magnitude:(k===1?1:0); min[k]=Math.min(min[k],outPos[i*3+k]); max[k]=Math.max(max[k],outPos[i*3+k]); }
  for(let k=0;k<2;k++) outUv[i*2+k]=s[k+6]/count;
});
const outIndex=Uint32Array.from(triangles, value=>remap[value]);
const chunks=[], views=[]; let offset=0;
function view(bytes,target) { const pad=(-offset)&3; if(pad) {chunks.push(Buffer.alloc(pad));offset+=pad;} const index=views.length; views.push({buffer:0,byteOffset:offset,byteLength:bytes.length,...(target?{target}:{})}); chunks.push(bytes);offset+=bytes.length; return index; }
const typed = a => Buffer.from(a.buffer,a.byteOffset,a.byteLength);
const p=view(typed(outPos),34962), n=view(typed(outNormal),34962), t=view(typed(outUv),34962), f=view(typed(outIndex),34963);
doc.accessors=[{bufferView:p,componentType:5126,count:ordered.length,type:'VEC3',min,max},{bufferView:n,componentType:5126,count:ordered.length,type:'VEC3'},{bufferView:t,componentType:5126,count:ordered.length,type:'VEC2'},{bufferView:f,componentType:5125,count:outIndex.length,type:'SCALAR'}];
primitive.attributes={POSITION:0,NORMAL:1,TEXCOORD_0:2}; primitive.indices=3;
const imageSizes=[];
doc.images.forEach((image,i)=>{
  const original=doc.bufferViews[image.bufferView], bytes=buffer.subarray(bin+(original.byteOffset||0),bin+(original.byteOffset||0)+original.byteLength);
  const size=i===1?512:1024, codec=i===0?'mjpeg':'png';
  const result=spawnSync('ffmpeg',['-v','error','-i','pipe:0','-vf',`scale=${size}:${size}:force_original_aspect_ratio=decrease`,'-frames:v','1','-c:v',codec,...(i===0?['-q:v','3']:[]),'-f','image2pipe','pipe:1'],{input:bytes,maxBuffer:40*1024*1024});
  if(result.status!==0) throw Error(`ffmpeg failed: ${result.stderr}`);
  image.bufferView=view(result.stdout); image.mimeType=i===0?'image/jpeg':'image/png'; delete image.uri; imageSizes.push(size);
});
const pad=(-offset)&3; if(pad){chunks.push(Buffer.alloc(pad));offset+=pad;}
doc.bufferViews=views; doc.buffers=[{byteLength:offset}];
let json=Buffer.from(JSON.stringify(doc)); json=Buffer.concat([json,Buffer.alloc((-json.length)&3,0x20)]);
const header=Buffer.alloc(20), binHeader=Buffer.alloc(8); header.write('glTF');header.writeUInt32LE(2,4);header.writeUInt32LE(12+8+json.length+8+offset,8);header.writeUInt32LE(json.length,12);header.write('JSON',16);binHeader.writeUInt32LE(offset,0);binHeader.write('BIN\0',4);
fs.writeFileSync(output,Buffer.concat([header,json,binHeader,...chunks]));
const report={source:path.basename(input),sourceBytes:buffer.length,sourceSha256:crypto.createHash('sha256').update(buffer).digest('hex'),output:path.basename(output),outputBytes:fs.statSync(output).size,originalVertices:pos.length/3,originalTriangles:faces.length/3,vertices:ordered.length,triangles:outIndex.length/3,textureMaxSizes:imageSizes,grid};
fs.writeFileSync(path.join(path.dirname(output),'optimization-cruiser-20261230.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify(report));
