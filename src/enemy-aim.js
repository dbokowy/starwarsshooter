import * as THREE from 'three';
// Add a small angular error to straight, non-homing shots while preserving the forward hemisphere.
export function applyAimSpread(targetDirection, forward, spread, random=Math.random) {
  const result=targetDirection.clone().normalize();
  if (!(spread>0)) return result;
  const axis=new THREE.Vector3().crossVectors(result,new THREE.Vector3(0,1,0));
  if (axis.lengthSq()<1e-10) axis.set(1,0,0); else axis.normalize();
  const vertical=new THREE.Vector3().crossVectors(axis,result).normalize();
  const angle=random()*Math.PI*2, radius=Math.sqrt(random())*spread;
  result.addScaledVector(axis,Math.cos(angle)*radius).addScaledVector(vertical,Math.sin(angle)*radius).normalize();
  const component=result.dot(forward);
  if (component<0) result.addScaledVector(forward,-component).normalize();
  return result;
}
