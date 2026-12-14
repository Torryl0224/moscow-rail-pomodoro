// Bends every lit/unlit three.js material along the track's curvature: each vertex is shifted sideways (z)
// by the lateral offset of the track at its distance x from our train. The train sits at x = 0, tangent to the curve.
import * as THREE from 'three';
export const BEND_N = 81;
export const BEND = { uBend: { value: new Float32Array(BEND_N) }, uBendX0: { value: -3000 }, uBendStep: { value: 150 } };
const CODE = `vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
	mvPosition = batchingMatrix * mvPosition;
#endif
#ifdef USE_INSTANCING
	mvPosition = instanceMatrix * mvPosition;
#endif
vec4 bwp = modelMatrix * mvPosition;
{ float bu = clamp( ( bwp.x - uBendX0 ) / uBendStep, 0.0, ${BEND_N - 1}.0 - 0.001 ); int bi = int( floor( bu ) ); bwp.z += mix( uBend[ bi ], uBend[ bi + 1 ], bu - float( bi ) ); }
mvPosition = viewMatrix * bwp;
gl_Position = projectionMatrix * mvPosition;`;
export function bendPatch(sh) {
  if (!sh.vertexShader.includes('#include <project_vertex>')) return;
  Object.assign(sh.uniforms, BEND);
  sh.vertexShader = `uniform float uBend[ ${BEND_N} ];\nuniform float uBendX0;\nuniform float uBendStep;\n` + sh.vertexShader.replace('#include <project_vertex>', CODE);
}
// every material uses the patch unless it sets its own onBeforeCompile (which must then call bendPatch itself)
THREE.Material.prototype.onBeforeCompile = function (sh) { bendPatch(sh); };
