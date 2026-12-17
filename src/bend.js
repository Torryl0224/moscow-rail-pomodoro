// Bends every lit/unlit three.js material along the track's curvature: each vertex is shifted sideways (z)
// by the lateral offset of the track at its distance x from our train. The train sits at x = 0, tangent to the curve.
import * as THREE from 'three';
export const BEND_N = 81;
// The samples are spread quadratically: x = cF * m^2 ahead and x = -cB * m^2 behind (m = sample index from the train), so they are only
// 2.5-7.5 m apart around the train (a car follows the curve smoothly, with no kink) and ~300 m apart far away.
export const BEND = { uBend: { value: new Float32Array(BEND_N) }, uBJ0: { value: 20 }, uBCF: { value: 2.5 }, uBCB: { value: 7.5 } };
const CODE = `vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
	mvPosition = batchingMatrix * mvPosition;
#endif
#ifdef USE_INSTANCING
	mvPosition = instanceMatrix * mvPosition;
#endif
vec4 bwp = modelMatrix * mvPosition;
{ float bm = bwp.x >= 0.0 ? sqrt( bwp.x / uBCF ) : - sqrt( - bwp.x / uBCB ); float bu = clamp( uBJ0 + bm, 0.0, ${BEND_N - 1}.0 - 0.001 ); int bi = int( floor( bu ) ); bwp.z += mix( uBend[ bi ], uBend[ bi + 1 ], bu - float( bi ) ); }
mvPosition = viewMatrix * bwp;
gl_Position = projectionMatrix * mvPosition;`;
export function bendPatch(sh) {
  if (!sh.vertexShader.includes('#include <project_vertex>')) return;
  Object.assign(sh.uniforms, BEND);
  sh.vertexShader = `uniform float uBend[ ${BEND_N} ];\nuniform float uBJ0;\nuniform float uBCF;\nuniform float uBCB;\n` + sh.vertexShader.replace('#include <project_vertex>', CODE);
}
// every material uses the patch unless it sets its own onBeforeCompile (which must then call bendPatch itself)
// a material with userData.noBend (the inside of the car you ride in) stays rigid: it is not bent along the track
THREE.Material.prototype.onBeforeCompile = function (sh) { if (this.userData && this.userData.noBend) return; bendPatch(sh); };
THREE.Material.prototype.customProgramCacheKey = function () { return this.userData && this.userData.noBend ? 'nobend' : 'bend'; };
export function noBend(root) { root.traverse(o => { const m = o.material; if (m) (Array.isArray(m) ? m : [m]).forEach(x => { x.userData = x.userData || {}; x.userData.noBend = true; }); }); }
