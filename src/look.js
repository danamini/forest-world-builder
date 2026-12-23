import { width as crop, visibleAnimal } from './reticle.js'
// Everything about light: surfaces, sun and sky, then the air itself (mist, shafts, motes) and the lens.
import * as THREE from 'three'
import { bones } from './gait.js'
import { hash } from './noise.js'
import { sunAt, sunTimes } from './daylight.js'
import { Sky } from 'three/addons/objects/Sky.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'

// SUN is whichever light is up, sun or moon; its colour carries its strength. The clock in light() moves all four.
const uTime = { value: 0 }, uDay = { value: 1 }, uWet = { value: 0 }, uMist = { value: 1 }, uTall = { value: 1000 }, uSunView = { value: new THREE.Vector3() }, sat = x => Math.min(1, Math.max(0, x))
const uWinter = {value:0}, uAutumn = {value:0}, uSpring = {value:0}, uDamp = {value:0}, uDark = {value:0}, uSpeed = {value:0}, uWind = {value:0}
const SUN = new THREE.Vector3(), SUN_COLOR = new THREE.Color(), FOG = new THREE.Color()

// Past the shadow map's reach the sun dims to average canopy shade, so the map has no visible edge.
THREE.ShaderChunk.shadowmap_pars_fragment = THREE.ShaderChunk.shadowmap_pars_fragment.replace('return mix( 1.0, shadow, shadowIntensity );',
  'vec2 rim = abs( shadowCoord.xy - .5 ); shadow = mix( shadow, .3, smoothstep( .38, .5, max( rim.x, rim.y ) ) ); return mix( 1.0, shadow, shadowIntensity );')

// The stock filter spins its samples at random from pixel to pixel, which shows as a weave on still water and bare soil. Hold them still:
// each is already a soft two by two, so the edge stays smooth.
THREE.ShaderChunk.shadowmap_pars_fragment = THREE.ShaderChunk.shadowmap_pars_fragment.replaceAll('interleavedGradientNoise( gl_FragCoord.xy ) * PI2', '.6')

// Nothing pops in: every instance carries its layer's reach and shrinks into the ground as the walker leaves it behind. Its shadow shrinks with it.
THREE.ShaderChunk.uv_pars_vertex += '\n#ifdef USE_INSTANCING\nattribute float reach;\n#endif'
THREE.ShaderChunk.project_vertex = THREE.ShaderChunk.project_vertex.replace('mvPosition = instanceMatrix * mvPosition;', `mvPosition = instanceMatrix * mvPosition;
  vec3 eye = cameraPosition; // the shadow pass (the only orthographic one) sees from the sun, 220 m up its own axis from the walker: step back down it
  if (projectionMatrix[3].w > .5) eye -= 220. * vec3(viewMatrix[0].z, viewMatrix[1].z, viewMatrix[2].z);
  mvPosition.xyz = mix(instanceMatrix[3].xyz, mvPosition.xyz, clamp(5. - 5. * distance(eye.xz, instanceMatrix[3].xz) / reach, 0., 1.));`)

// ---------------------------------------------------------------- surfaces
// organic(): one patch gives a material wind, wingbeats, soft two-sided shading and light through the leaf.
function organic(m, { sway = '0.', flap = 0, glow = 0 }) {
  m.customProgramCacheKey = () => sway + flap + glow // the patch text is the same for all three, so without this they share the first one's program
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uTime, uSunView, uSunCol: { value: SUN_COLOR } })
    s.vertexShader = 'uniform float uTime, uWet, uSpeed, uWind;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 wp = (instanceMatrix * vec4(position, 1.)).xyz; float sc = length(instanceMatrix[0].xyz);
      float gust = (.55 + .45 * sin(uTime * .65 - wp.x * .18 - wp.z * .09)) * (1. + uWet * 1.3);
      gust *= smoothstep(0., .38, position.y);
      transformed.xz += (${sway}) * gust * (sin(uTime * 1.3 + wp.x * .3 + wp.z * .2) * .07 + sin(uTime * 3.7 + wp.x * 2.1 + wp.y * 1.7) * .025) / sc;
      ${flap ? '' : `vec2 away = wp.xz-cameraPosition.xz;
      float push = (1.-smoothstep(.12,.83,length(away))) * (1.-smoothstep(1.86,2.3,cameraPosition.y-wp.y));
      vec2 bend = away * push * (smoothstep(.01,.4,position.y) + uSpeed*.14);
      transformed += transpose(mat3(instanceMatrix))*vec3(bend.x, push*uSpeed*.015, bend.y)/max(.001,sc*sc);
      transformed.z += gust * .05*cos(uWind + wp.z*.4)/max(sc,.01);`}
      #ifdef USE_INSTANCING_COLOR // absent until a layer has scattered its first instance
      float span = abs(position.x), ph = uTime * uv.y + instanceColor.r * 60.; // a flyer's uv holds its beat: swing, rate
      ${flap ? `if (uv.x != 0.) {
        float beat = uv.x * (.44 + sin(ph));
        transformed.x *= cos(beat);
        transformed.y += span * sin(beat);
      }` : ''}
      #endif`)
    s.fragmentShader = 'uniform vec3 uSunView, uSunCol;\n' + s.fragmentShader
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.directDiffuse += diffuseColor.rgb * uSunCol * pow(max(dot(normalize(-vViewPosition), uSunView), 0.), 3.) * ${glow.toFixed(2)};`)
  }
  return m
}

// rigged(): each vertex follows up to four bones, read from the row of the bone texture its animal was given this frame.
function rigged(m, lit) {
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uDay, uTall, uTime, uBones: { value: bones }, uSunView, uSunCol: { value: SUN_COLOR } })
    s.vertexShader = `attribute vec4 bone, weight; attribute float skeleton; uniform highp sampler2D uBones; uniform float uDay, uTall; varying vec4 vCoat; varying float vGlint;
      mat4 boneAt(float b) {
        int x = int(b) * 3, y = int(skeleton);
        vec4 r = texelFetch(uBones, ivec2(x, y), 0), u = texelFetch(uBones, ivec2(x + 1, y), 0), f = texelFetch(uBones, ivec2(x + 2, y), 0);
        return mat4(r.x, u.x, f.x, 0., r.y, u.y, f.y, 0., r.z, u.z, f.z, 0., r.w, u.w, f.w, 1.);
      }
      mat4 rig() {
        mat4 m = boneAt(bone.x) * weight.x;
        if (weight.y > 0.) m += boneAt(bone.y) * weight.y;
        if (weight.z > 0.) m += boneAt(bone.z) * weight.z;
        if (weight.w > 0.) m += boneAt(bone.w) * weight.w;
        return m;
      }\n` + s.vertexShader.replace('#include <begin_vertex>', lit ? 'vec3 transformed = (posed * vec4(swollen, 1.)).xyz; vCoat = vec4(position * pow(2. * fract(skeleton), -.62), uv.x); vLie = uv.y; vGrain = pow(2. * fract(skeleton), .5);' : 'vec3 transformed = (rig() * vec4(position, 1.)).xyz;')
      .replace('#include <beginnormal_vertex>', `mat4 posed = rig(); vec3 objectNormal = mat3(posed) * normal, swollen = position;
        ${lit ? `// an eye only throws light back at night, with the head up and turned straight at whoever is looking
        vec3 toMe = cameraPosition - instanceMatrix[3].xyz, ahead = normalize(mat3(instanceMatrix) * (mat3(boneAt(4.)) * vec3(0., -.1, 1.)));
        vGlint = (1. - uDay) * (1. - uDay) * smoothstep(.82, .97, dot(ahead, normalize(toMe)));
        if (uv.x < -.5) swollen += normal * vGlint * clamp(2.6 * length(toMe) / (projectionMatrix[1].y * uTall) + .17 * (uv.x + 1.), 0., -.4 * (uv.x + 1.)); // and far off it stays a pixel or two across, though never so swollen that the pair run together` : ''}`)
    if (!lit) return
    s.vertexShader = 'varying float vLie, vGrain;\n' + s.vertexShader
    s.fragmentShader = `varying vec4 vCoat; varying float vGlint, vLie, vGrain; uniform vec3 uSunView, uSunCol;
      float fh(vec3 p) { p = fract(p * .3183099 + .1) * 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float fn(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); vec2 e = vec2(0., 1.);
        return mix(mix(mix(fh(i), fh(i + e.yxx), f.x), mix(fh(i + e.xyx), fh(i + e.yyx), f.x), f.y), mix(mix(fh(i + e.xxy), fh(i + e.yxy), f.x), mix(fh(i + e.xyy), fh(i + e.yyy), f.x), f.y), f.z); }
      // One round spot to a cell, some cells left bare.
      float spot(vec3 p) { vec3 i = floor(p), f = fract(p); float near = 1.;
        for (int k = 0; k < 8; k++) { vec3 o = vec3(k & 1, k >> 1 & 1, k >> 2) - step(f, vec3(.5)), c = i + o; near = min(near, distance(f, o + .3 + .4 * vec3(fh(c), fh(c + 7.3), fh(c + 3.1))) + .3 * step(.72, fh(c + 1.7))); }
        return smoothstep(.31, .2, near); }
      // Hair, drawn out along the way it lies: down a limb, back along the trunk.
      float hair(vec3 p) { return mix(fn(p * vec3(260., 210., 34.)), fn(p * vec3(260., 40., 230.)), vLie); }\n` +
      s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        float eyeball = step(vCoat.w, -.5);
        vec3 glint = diffuseColor.rgb * eyeball;
        float close = clamp(1.6 - length(vViewPosition) * .06 / vGrain, 0., 1.), strand = close > 0. ? hair(vCoat.xyz) : .5, tuft = fn(vCoat.xyz * vec3(38., 38., 17.));
        diffuseColor.rgb *= (.8 + .4 * tuft) * mix(1., .74 + .52 * strand, close);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .78, .62), max(vCoat.w, 0.) * spot(vCoat.xyz * 15.)); // a fawn's dapples
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.013, .009, .007), eyeball);`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .09, eyeball);')
        .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        // tufts catch the light on one side
        normal = normalize(normal + (1. - eyeball) * close * (strand - .5) * vec3(-.34, .3, 0.) - (1. - eyeball) * .22 * vec3(tuft - .5, .5 - tuft, 0.));`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        // Guard hairs stand proud of the outline, so light from behind catches in them and the edge never goes hard.
        float edge = pow(1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.), 2.4) * (1. - eyeball);
        float behind = pow(max(dot(normalize(-vViewPosition), uSunView), 0.), 2.);
        reflectedLight.directDiffuse += (diffuseColor.rgb + .06) * uSunCol * edge * (.12 + 1.5 * behind) * furLight;
        vec3 floorLight = mix(vec3(1.02, .8, .56), vec3(2.7, 2.75, 2.8), uWinter); // leaf litter lights a belly, and snow lights it better
        reflectedLight.indirectDiffuse *= (1. + .55 * edge) * mix(vec3(1.), floorLight, clamp(.35 - (vec4(normal, 0.) * viewMatrix).y, 0., 1.));`)
        .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ]', 'directLight.color *= furLight = ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ]'))
        .replace('void main() {', 'float furLight = 1.;\nvoid main() {')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += glint * 1.2 * vGlint * pow(max(normalize(vNormal).z, 0.), 2.); // brightest at the middle of the eye, gone at its rim: a glint, not a lamp')
  }
  return m
}

// feathered(): beats a wing at the shoulder and again at the wrist, or lays it along the flank. flight: stroke, how hard, how far shut, down and at rest.
function feathered(m) {
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uSunView, uSunCol: { value: SUN_COLOR } })
    s.vertexShader = `attribute vec3 folded, part; attribute vec4 flight; varying float vWing;\n` + s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = feathers;')
      .replace('#include <beginnormal_vertex>', `vec3 feathers = position, objectNormal = normal;
        float side = sign(part.x), far = abs(part.x), rest = flight.w, shut = max(flight.z, rest);
        vWing = step(.001, far);
        if (far > 0.) {
          float wrist = .42, down = sin(flight.x), lag = sin(flight.x - 1.05), up = max(0., cos(flight.x)) * flight.y;
          float inner = .1 + flight.y * (.72 * down + .1), outer = inner * .55 + flight.y * (.85 * lag - .25 * up) + .06;
          // The hand sweeps back and closes on the way up, then opens for the pull down.
          float back = up * .75 * smoothstep(wrist - .1, 1., far);
          float x = abs(feathers.x), root = .06 * length(folded.xz), bend = x * wrist / max(far, .001);
          feathers.z -= x * back * .5; x *= 1. - .28 * back;
          float near = min(x, bend), beyond = max(0., x - bend);
          feathers.y += near * sin(inner) + beyond * sin(outer) - feathers.z * .22 * cos(flight.x) * flight.y;
          feathers.x = side * (near * cos(inner) + beyond * cos(outer));
          float lean = mix(inner, outer, smoothstep(wrist - .12, wrist + .12, far));
          objectNormal = vec3(-side * sin(lean), cos(lean), .12);
          objectNormal = mix(objectNormal, normalize(vec3(side * .86, .5, -.1)), shut);
          vWing *= 1. - .45 * shut;
        } else {
          float c = cos(part.z * rest), k = sin(part.z * rest);
          objectNormal.yz = vec2(normal.y * c + normal.z * k, normal.z * c - normal.y * k);
        }
        // Wings shut in mid flight lie along a level body; only a perched bird tips up and puts its feet down.
        vec3 level = far > 0. ? vec3(folded.x, mix(folded.y, position.y * .4, .7), folded.z) : position;
        feathers = mix(feathers, mix(level, folded, rest), far > 0. ? shut : rest);`)
    s.fragmentShader = 'varying float vWing; uniform vec3 uSunView, uSunCol;\n' + s.fragmentShader
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0') + `
        if (vWing > .5 && dot(normal, vViewPosition) < 0.) normal = -normal; // a vane has two faces and no thickness`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        // Sun shines through a spread wing.
        reflectedLight.directDiffuse += (diffuseColor.rgb * .8 + .03) * uSunCol * pow(max(dot(normalize(-vViewPosition), uSunView), 0.), 2.) * max(0., vWing * 2. - 1.) * .5;`)
  }
  return m
}

export function materials(renderer, balanced) {
  const load = new THREE.TextureLoader(), tex = (name, rep = 1) => {
    const t = load.load(name)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.setScalar(rep)
    t.anisotropy = renderer.capabilities.getMaxAnisotropy()
    if (name.includes('_c')) t.colorSpace = THREE.SRGBColorSpace
    return t
  }
  const std = (o, name, rep) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, ...o,
    ...(name && { map: tex(name + '_c.webp', rep), normalMap: tex(name + '_n.webp', rep) }) })
  const two = { side: THREE.DoubleSide }
  const ground = std({ roughness: 1 }, 'ground')
  ground.onBeforeCompile = s => { // the same map at two scales hides the tile
    s.vertexShader = 'attribute float trailOffset, traffic; varying float vTrail, vTraffic;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvTrail = trailOffset; vTraffic = traffic;')
    s.fragmentShader = 'varying float vTrail, vTraffic;\n' + s.fragmentShader.replace('#include <map_fragment>', `vec3 g = texture2D(map, vMapUv).rgb; g = mix(vec3(dot(g, vec3(.4, .5, .1))), g, .65);
      diffuseColor.rgb *= g * (.45 + 9. * dot(texture2D(map, vMapUv * .13 + .4).rgb, vec3(.33))) * 3.6;
      // Break up the bright leaf bed with soil showing through in ragged patches.
      float humus = texture2D(map, vMapUv * .48 + .17).r;
      float dirt = smoothstep(.14, .48, humus + .25 * g.g);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.085, .058, .029) * (.48 + g.g * 2.), dirt * .63);
      float grit = texture2D(map, vMapUv * 2.7).g;
      float soil = texture2D(map, vMapUv * .31 + vec2(.19, .62)).g;
      float verge = abs(vTrail) + .72 * (g.r - .3) + .19 * sin(vMapUv.y * 1.8) + .52 * (soil - .24);
      float worn = 1. - smoothstep(.54, 1.28, verge);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.29, .177, .092) * (.24 + 1.5 * grit + .8 * g.r + .75 * soil), max(worn*.77,vTraffic*.89));
      vec2 drop = floor(vMapUv * 45.); float when = fract(sin(dot(drop, vec2(12.9898, 78.233))) * 43758.5453); // where a drop lands the ground flashes pale for an instant
      float age = fract(when + uTime * 1.3);
      float ring = abs(length(fract(vMapUv * 45.) - .5) - .46 * age);
      diffuseColor.rgb += (1.-uWinter) * uWet * .55 * step(.75, fract(when * 57.)) * (1. - age) * (1. - smoothstep(.02, .11, ring));`)
  }
  const wet = (m, name) => { // rain darkens every surface and gives it a sheen
    const was = m.onBeforeCompile, key = m.customProgramCacheKey()
    m.customProgramCacheKey = () => key + name
    m.onBeforeCompile = (s, r) => { was.call(m, s, r); Object.assign(s.uniforms, { uWet, uTime, uWinter, uAutumn, uSpring, uDamp, uDark, uSpeed, uWind })
      s.vertexShader = 'varying vec3 vSite;\n' + s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
        #ifdef USE_INSTANCING
        vSite = (instanceMatrix * vec4(transformed,1.)).xyz;
        #else
        vSite = transformed;
        #endif`)
      s.fragmentShader = 'varying vec3 vSite; uniform float uWet, uTime, uWinter, uAutumn, uSpring, uDamp, uDark;\n' + s.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
          diffuseColor.rgb *= 1. - .37 * uDamp;
          ${name === 'leaf' ? `// Averaging a sprig down for distance thins it. Give back what the smaller copies lose.
          vec2 wide = dFdx(vMapUv) * 2048., tall = dFdy(vMapUv) * 2048.;
          diffuseColor.a *= 1. + .2 * max(0., .5 * log2(max(dot(wide, wide), dot(tall, tall))));
          if(vMapUv.x<.5 || vMapUv.y>.5) {
            float red = .5+.5*sin(vSite.x*.35+vSite.z*.42);
            diffuseColor.rgb = mix(diffuseColor.rgb,vec3(2.8+red*1.3,1.22-red,.08)*diffuseColor.g,uAutumn);
            diffuseColor.rgb *= 1.+uSpring*vec3(.57,.28,.06);
          }` : ''}
          ${name === 'blade' || name === 'ground' ? 'diffuseColor.rgb *= vec3(1.+.68*uAutumn+.12*uSpring,1.-.26*uAutumn+.18*uSpring,1.-.23*uAutumn);' : ''}`)
        .replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
          float cloud = sin(.047*vSite.x+uTime*.12+sin(.11*vSite.z)) + sin(.079*vSite.z+uTime*.08);
          reflectedLight.directDiffuse *= 1.-.43*smoothstep(.42,1.63,cloud);
          ${name==='fungus' ? 'totalEmissiveRadiance += vec3(.07,.65,.37)*uDark*smoothstep(.45,.86,sin(vSite.z*.8+vSite.x*.65));' : ''}`)
        .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
          ${['wing','fur','feather','fungus'].includes(name) ? '' : `float upwards = (vec4(normal,0.)*viewMatrix).y;
          float snow = smoothstep(.12,.84,upwards+.14*sin(vSite.x*5.+vSite.z*3.));
          float crust = sin(vSite.z*2.37+sin(vSite.x*4.7))+sin(vSite.x*1.1+vSite.z*.65);
          float cover = smoothstep(.0,1.,uWinter+(crust*.65)*(1.-uWinter)*uWinter);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.74,.84,.94), snow*cover*.96);`}`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .28, .72 * uDamp);') }
    if (['wing', 'fur', 'feather'].includes(name)) {
      // Air uses only RGB. Mark visible wildlife in the spare half-float channel.
      // Use ±1537…2048 scaled by 16, exactly representable even in half precision.
      // A pixel with only 3 of 4 MSAA samples covered falls below the tag range.
      const compile = m.onBeforeCompile
      m.onBeforeCompile = (s, r) => {
        compile(s, r)
        s.vertexShader = 'attribute float animal; flat varying float vAnimal;\n' + s.vertexShader
          .replace('#include <project_vertex>', 'vAnimal = animal;\n#include <project_vertex>')
        s.fragmentShader = 'flat varying float vAnimal;\n' + s.fragmentShader
          .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a = vAnimal <= 512. ? -16. * (1536. + vAnimal) : 16. * (1024. + vAnimal);')
      }
    }
    return m
  }
  const bark = std({}, 'bark')
  bark.onBeforeCompile = s => {
    s.vertexShader = 'varying vec3 vWood;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWood = position;')
    s.fragmentShader = 'varying vec3 vWood;\n' + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      // Vertical fissures in the bark and irregular soft patches of lichen.
      vec3 detail = texture2D(map, vMapUv * vec2(3.2, 1.3)).rgb;
      diffuseColor.rgb *= .48 + detail * 2.2;
      float lichen = smoothstep(.29, .48, detail.g + .13 * sin(vWood.y * 4. + vWood.x * 13.));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.22, .285, .12), lichen * .7 * (1. - smoothstep(.5, 5., vWood.y)));`)
  }
  const all = {
    ground, bark, fungus: std({roughness:.6}), rock: std({ roughness: .85 }, 'rock', .4), plain: std({ roughness: .8 }),
    leaf: organic(std({ ...two, alphaTest: .45, alphaToCoverage: !balanced, roughness: .95 }, 'sprigs'), { sway: '1.', glow: .5 }),
    blade: organic(std({ ...two, roughness: 1 }), { sway: 'position.y * 3.', glow: .12 }),
    wing: organic(std({ ...two }), { flap: 1 }),
    feather: feathered(std({ ...two, roughness: .72 })),
    fur: Object.assign(rigged(std({ roughness: 1 }), 1), { shade: rigged(new THREE.MeshDepthMaterial()) }),
  }
  for (const k in all) wet(all[k], k)
  return all
}

// ---------------------------------------------------------------- sun, moon and sky
// Returns the clock: give it the hour, how hard it rains and where the walker stands; it sets every light and says how much day there is.
export function light(scene, renderer, balanced) {
  const sun = new THREE.DirectionalLight(0, 5.5), s = sun.shadow
  sun.color = SUN_COLOR
  s.radius = 1.65
  s.mapSize.setScalar(balanced ? 2048 : 4096); s.bias = -.0005; s.normalBias = .06
  Object.assign(s.camera, { left: -85, right: 85, top: 85, bottom: -85, near: 1, far: 420 })
  sun.castShadow = true
  const sky = new Sky()
  sky.scale.setScalar(1500)
  sky.material.uniforms.uWet = uWet
  sky.material.fragmentShader = 'uniform float uWet;\n' + sky.material.fragmentShader.replace(
    'gl_FragColor = vec4( texColor, 1.0 );', `
      float twilight = 1. - smoothstep(.0, .24, abs(vSunDirection.y));
      float horizon = exp(-max(direction.y, 0.) * 5.);
      texColor += vec3(.8, .18, .065) * twilight * horizon * (.3 + max(cosTheta, 0.));
      float halo = max(-cosTheta, 0.);
      texColor += vec3(.23, .42, .75) * smoothstep(.02, .26, -vSunDirection.y)
        * (.24 * pow(halo, 25.) + .85 * pow(halo, 490.));
      // Compress the bright horizon separately from the small solar disc.
      float peak = max(texColor.r, max(texColor.g, texColor.b));
      texColor /= 1. + .35 * max(peak - .6, 0.);
      texColor += vec3(3.6, 3., 2.2) * sundisc * (1. - uWet);
      float grey = dot(texColor, vec3(.24, .68, .08));
      texColor = mix(texColor, vec3(.54, .68, .81) * grey / (1. + grey * .58), uWet);
      gl_FragColor = vec4(texColor, 1.);`)

  Object.assign(sky.material.uniforms, { turbidity: { value: 7 }, rayleigh: { value: 1.4 }, mieCoefficient: { value: .006 }, mieDirectionalG: { value: .86 } })
  sky.material.uniforms.sunPosition.value.set(0, .72, .7)
  const pmrem = new THREE.PMREMGenerator(renderer), box = new THREE.Scene().add(sky)
  scene.environment = pmrem.fromScene(box).texture // the sky lights the forest too
  const hemi = new THREE.HemisphereLight(0, 0x2a3018), S = sky.material.uniforms.sunPosition.value, c = new THREE.Color()
  const dots = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 1500 }, () => new THREE.Vector3().randomDirection().multiplyScalar(.45)))
  const stars = new THREE.Points(dots, new THREE.PointsMaterial({ size: 1.6 * renderer.getPixelRatio(), sizeAttenuation: false, transparent: true, depthWrite: false }))
  const moon = new THREE.Mesh(new THREE.SphereGeometry(.009), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 3.2, 3.6) }))
  sky.add(stars, moon)
  scene.add(sky, sun, sun.target, hemi)
  for (const object of [sky,sun,hemi,moon,stars]) object.layers.enable(1)
  const U = sky.material.uniforms
  const right = new THREE.Vector3(), up = new THREE.Vector3(), delta = new THREE.Vector3()
  const texel = (s.camera.right - s.camera.left) / s.mapSize.x
  return Object.assign((hour, rain, x, y, z, state, guide, environment, dt) => {
    uWinter.value = state.cover.Winter
    uSpring.value = state.cover.Spring
    uAutumn.value = state.cover.Autumn
    uDamp.value = Math.max(state.damp, .42 * sat(1-Math.abs(hour-sunTimes(state.daylight).rise-.8)/2)) // dew
    uSpeed.value = Math.min(7,state.speed)
    uWind.value = state.wind
    // Rotate the solar arc across the trail. Morning light comes through the trees ahead.
    const { up: rise, east, south } = sunAt(hour, state.daylight) // 55 degrees up on a July noon, 24 in January
    S.set(.73 * east - .683 * south, rise, -.683 * east - .73 * south).normalize()
    const e = S.y, day = sat(e * 5 + .9), high = sat(e * 2.5)                      // full day until the sun touches the horizon, then about an hour of dusk
    SUN.copy(S).multiplyScalar(e > 0 ? 1 : -1)                                 // the moon rides opposite the sun
    U.time.value = uTime.value * .6 + 900.; U.showSunDisc.value = sat(1 + e * 40) * (1 - rain); U.cloudCoverage.value = .35 + .6 * state.cloud                  // clouds drift at their own pace, whatever the clock does, and close over for a shower
    uWet.value = rain; uMist.value = 2 - 1.2 * high + 1.2 * rain                 // mist gathers at dawn, dusk, night and in rain
    if (e > 0) SUN_COLOR.setRGB(1.15, .4 + .51 * high, .14 + .45 * high).multiplyScalar(sat(e * 6) * (1 - .85 * state.cloud))
    else SUN_COLOR.setRGB(.5, .65, 1).multiplyScalar(.3 * sat(-e * 6) * (1 - .8 * rain))
    FOG.setRGB(.018, .041, .083).lerp(c.setRGB(.54 - .26 * high, .29 + .11 * high, .2 + .24 * high), day)
    hemi.color.setRGB(.25, .35, .6).lerp(c.setRGB(.56, .75, 1.04), day) // warm when the sun is low
    FOG.lerp(c.setRGB(.12, .18, .24).multiplyScalar(.12 + .88 * day), .8 * rain)                                 // rain greys the air
    hemi.intensity = .47 * (.55 + .45 * day) * (1 - .3 * rain)
    scene.environmentIntensity = .18 * day * (1 + rain)                    // and wet things shine back the sky
    hemi.intensity += state.flash * 2.5
    uDark.value = 1-day
    const target = (2.05 - 1.05 * day) * (1 - .16 * environment.glade - .19 * uWinter.value) * 2 ** guide.exposure
    renderer.toneMappingExposure += (target-renderer.toneMappingExposure) * (1-Math.exp(-dt*3))                      // eyes open up in the dark
    stars.material.opacity = (1 - day) * (1 - rain)
    moon.visible = e < 0
    moon.material.color.setRGB(3, 3.2, 3.6).multiplyScalar(1 - .9 * rain)
    moon.position.copy(S).multiplyScalar(-.45)
    // Follow the walker in whole shadow texels along the light camera's axes.
    // Work relative to the last centre so a turning sun stays stable far down the trail.
    const centre = sun.target.position
    right.set(SUN.z, 0, -SUN.x).normalize()
    up.crossVectors(SUN, right)
    delta.set(x,y,z).sub(centre)
    centre.addScaledVector(right, Math.round(delta.dot(right) / texel) * texel)
    centre.addScaledVector(up, Math.round(delta.dot(up) / texel) * texel)
    centre.addScaledVector(SUN, delta.dot(SUN))
    sun.position.copy(SUN).multiplyScalar(220).add(centre)
    sky.position.set(x, 0, z)
    return uDay.value = day
  }, { sun })
}

// motes: dust and pollen by day, a few fireflies by night, and rain; each one cloud of points that wraps around the walker forever
export function motes(scene) {
  const cloud = (n, vertexShader, fragmentShader) => {
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3).map(() => Math.random() * 40), 3))
    const m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime, uDay, uWet, uWinter }, vertexShader, fragmentShader }))
    m.frustumCulled = false
    scene.add(m)
  }
  cloud(1900, `uniform float uTime, uDay, uWet, uWinter; varying float a;
      void main() { vec3 q = position + vec3(sin(uTime * .2 + position.y), -uTime * .04 + sin(uTime * .3 + position.x) * .3, cos(uTime * .17 + position.z)) ;
        q = mod(q - cameraPosition, 40.) - 20.; a = smoothstep(20., 8., length(q)) * (.5 + .5 * sin(uTime * 2. + position.x * 40.)) * mix(step(.9, fract(position.x * 7.3)) * 3., 1., uDay);
        vec4 mv = viewMatrix * vec4(q + cameraPosition, 1.); gl_Position = projectionMatrix * mv; a *= (1. - uWet) * (1.-uWinter) * smoothstep(.3, 2., -mv.z);
        gl_PointSize = clamp(mix(125., 35., uDay) / -mv.z, 1., 36.); }`,
    `uniform float uDay; varying float a; void main() { float d = length(gl_PointCoord - .5); gl_FragColor = vec4(mix(vec3(.7, 1., .18), vec3(1., .78, .38), uDay) * a * (exp(-d*d*130.) * 1.8 + .14 * exp(-d*d*18.)), 1.); }`)
  // rain: each drop is a sprite with a streak drawn down it, leaning the way the drop is really travelling across the screen; near ones long and soft, far ones a fine veil
  cloud(11000, `uniform float uTime, uWet, uWinter; varying vec4 a;
      void main() {
        // A stable threshold per flake lets a shower thicken without reshuffling it.
        float seed = fract(dot(position, vec3(3.17,7.39,5.23)));
        float size = fract(position.z * 9.13);
        float density = smoothstep(seed, seed + .055, uWet * 1.055);
        float amount = mix(uWet, density, uWinter);
        if (amount <= 0.) { gl_Position = vec4(2.,2.,2.,1.); gl_PointSize = 1.; return; }
        vec3 fall = mix(vec3(3., -(10. + fract(position.x * 9.) * 6.), .8), vec3(.44,-.65-1.15*size,.17),uWinter);
        vec3 drift = vec3(.52*sin(uTime*.84+position.y)+.8*sin(uTime*.43),0.,.31*cos(uTime*.72+position.x));
        vec3 q = mod(position + uTime * fall + uWinter * drift - cameraPosition, 40.) - 20.;
        vec4 mv = viewMatrix * vec4(q + cameraPosition, 1.);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(mix(330., 28.+36.*size,uWinter) / -mv.z, 3., 56.);
        vec2 on = (viewMatrix * vec4(fall, 0.)).xy;
        float sheet = sin(uTime * .6 + position.z * .3 + position.x * .2);
        a = vec4(amount * (1.-smoothstep(13.,20.,length(q))) * smoothstep(.4, 2.5, -mv.z) * mix(.55+.45*sheet,.76+.24*sheet,uWinter),
          clamp(on.x / min(on.y, -1.), -.7, .7), .2 + .3 * fract(position.z * 13.), gl_PointSize); }`,
    `uniform float uDay,uWinter; varying vec4 a; void main() { vec2 p = gl_PointCoord - .5; float w = max(.03, 1. / a.w);
      gl_FragColor = vec4(vec3(.62, .7, .8) * a.x * mix(smoothstep(w, 0., abs(p.x - p.y * a.y)) * smoothstep(a.z, a.z * .3, abs(p.y)),1.-smoothstep(.12,.5,length(p)),uWinter) * (.18 + .75 * uDay), 1.); }`)
}

// ---------------------------------------------------------------- air and lens
// Fog marches each view ray through the sun's shadow map: lit fog becomes shafts, and a drifting
// noise layer pools as mist near the ground. It is soft, so it is marched at half size (a quarter of the rays)
// and Air lays it over the scene. Lens adds what a camera adds.
const Fog = {
  uniforms: { tDepth: { value: null }, tShadow: { value: null }, uInvProj: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() },
    uShadow: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() }, uSun: { value: SUN }, uSunCol: { value: SUN_COLOR }, uFog: { value: FOG }, uTime, uGround: { value: 0 }, uOpen: { value: 0 }, tNoise: { value: null } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `
    uniform sampler2D tTerrain; uniform vec3 uTerrainGrid;
    uniform sampler2D tDepth; uniform sampler2DShadow tShadow; uniform mat4 uInvProj, uCamWorld, uShadow;
    uniform vec3 uCam, uSun, uSunCol, uFog; uniform float uTime, uGround, uOpen, uMist, uWet; varying vec2 vUv;
    // Value noise read from a tile. Easing the coordinate first lets the hardware's straight blend follow the same curve.
    uniform highp sampler3D tNoise;
    float n3(vec3 x) { vec3 i = floor(x), f = fract(x); return textureLod(tNoise, (i + f * f * (3. - 2. * f) + .5) / 32., 0.).r; }
    void main() {
      vec4 v = uInvProj * vec4(vUv * 2. - 1., texture2D(tDepth, vUv).x * 2. - 1., 1.);
      vec3 ray = (uCamWorld * vec4(v.xyz / v.w, 0.)).xyz, dir = normalize(ray);
      float len = min(length(ray), 260.), mu = dot(dir, uSun), g = .62;
      float phase = .25 + .58 * (1. - g * g) / pow(1. + g * g - 2. * g * mu, 1.5);
      // A thin layer of distant air stays visible even above the ground mist.
      // Let the sky overhead and already overcast views keep their contrast.
      float haze = .0016 * (1. - smoothstep(.08, .55, dir.y)) * (1. - .65*uWet);
      // Stable stratified samples keep shafts still while the mist itself drifts.
      float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
      float T = 1., s0 = 0., bare = 0.; vec3 L = vec3(0.);
      for (int i = 0; i < 6; i++) { // how much of this ray runs in open sun: there the mist has burnt off, or a meadow would be a wall of white
        vec4 sc = uShadow * vec4(uCam + dir * len * (float(i) + jit) / 6., 1.); vec2 rim = abs(sc.xy - .5);
        bare += mix(texture(tShadow, vec3(sc.xy, min(sc.z - .0015, 1.))), .3, smoothstep(.38, .5, max(rim.x, rim.y))) / 6.;
      }
      float thin = 1. - .8 * smoothstep(.35, .85, bare);
      for (int i = 0; i < 24; i++) {
        float s1 = len * pow((float(i) + 1.) / 24., 1.8), s = mix(s0, s1, jit);
        vec3 p = uCam + dir * s;
        float mist = exp(-max(p.y - uGround, 0.) * .45) * smoothstep(.3, .8, n3(p * vec3(.05, .12, .05) + vec3(uTime * .03, 0., uTime * .02)) * .7 + n3(p * .21 - uTime * .04) * .3);
        vec4 sc = uShadow * vec4(p, 1.);
        vec2 rim = abs(sc.xy - .5);
        float lit = mix(texture(tShadow, vec3(sc.xy, min(sc.z - .0015, 1.))), .3, smoothstep(.38, .5, max(rim.x, rim.y)));
        float veil = smoothstep(2., 21., s);
        float density = .0026 * (.5 + .5 * thin) + .006 * uWet + .016 * uMist * mist * thin * (1. - .6 * uOpen);
        density *= .09 + .91 * veil;
        density += haze * smoothstep(12., 38., s) * (1. - smoothstep(85., 150., s));
        // Shallow ribbons drift across the trail and break up around the vegetation.
        if (s < 65.) {
          vec2 uv = (p.xz - uTerrainGrid.xy) / uTerrainGrid.z + .5;
          float above = p.y - textureLod(tTerrain, uv, 0.).r;
          if (above < 1.2) {
            vec2 wind = p.xz - vec2(.23, .08) * uTime;
            float bank = n3(vec3(wind * vec2(.13, .31), uTime * .025));
            float curl = n3(vec3(wind * .68, above * 2. + uTime * .09));
            float thickness = .15 + .77 * bank + .24 * curl;
            float layer = 1. - smoothstep(.06, thickness, above);
            float coverage = smoothstep(.25, .72, bank * .75 + curl * .25);
            density += .17 * layer * coverage * (.58 + .42 * uMist)
              * smoothstep(1., 5., s) * (1. - smoothstep(38., 65., s));
          }
        }
        float a = 1. - exp(-density * (s1 - s0));
        L += T * a * (uSunCol * lit * (phase / (1. + .37 * phase)) * (.31 + 1.15 * thin) + uFog); // lit by the sun where it reaches, by the sky everywhere
        T *= 1. - a; s0 = s1;
      }
      gl_FragColor = vec4(L, T); // light the air adds, and how much of the scene still shows through it
    }`,
}

// The march is jittered from pixel to pixel in a pattern that evens out over any three by three. Average that, without crossing an edge.
const Settle = {
  uniforms: { tFog: { value: null }, tDepth: { value: null } },
  vertexShader: Fog.vertexShader,
  fragmentShader: `uniform sampler2D tFog, tDepth; varying vec2 vUv;
    float far(vec2 uv) { return 1. / (1.0001 - texture2D(tDepth, uv).x); }
    void main() {
      vec2 texel = 1. / vec2(textureSize(tFog, 0)); float z = far(vUv), sum = 0.; vec4 fog = vec4(0.);
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        vec2 uv = vUv + vec2(x, y) * texel;
        float w = 1. / (1. + 60. * abs(far(uv) / z - 1.));
        fog += texture2D(tFog, uv) * w; sum += w;
      }
      gl_FragColor = fog / sum;
    }`,
}

const Air = {
  uniforms: { uFocus:{value:0}, tScene: { value: null }, tDepth: { value: null }, tFog: { value: null }, uTexel: { value: new THREE.Vector2() } },
  vertexShader: Fog.vertexShader,
  fragmentShader: `uniform float uFocus; uniform sampler2D tScene, tDepth, tFog; uniform vec2 uTexel; varying vec2 vUv;
    float far(float d) { return 1. / (1.0001 - d); }
    void main() { // of the four fog texels around this pixel, lean on those at its own depth, so mist does not bleed across a trunk's edge
      float depth = texture2D(tDepth, vUv).x;
      float z = far(depth), sum = 0.; vec4 fog = vec4(0.);
      vec2 p = vUv / uTexel - .5, f = fract(p), base = (floor(p) + .5) * uTexel;
      for (int i = 0; i < 4; i++) {
        vec2 o = vec2(float(i & 1), float(i >> 1)), uv = base + o * uTexel, b = mix(1. - f, f, o);
        float w = (b.x * b.y + .01) / (.02 * z + abs(z - far(texture2D(tDepth, uv).x)));
        fog += texture2D(tFog, uv) * w; sum += w;
      }
      fog /= sum;
      // Opposite depth samples cancel a continuous slope. A nearby ridge or a stem
      // breaks that symmetry and shades the ground beneath it, before mist is added.
      float occlusion = 0.;
      if (z < 135.) {
        for (int i = 0; i < 6; i++) {
          float angle = float(i) * 1.618;
          float radius = mix(14., 65., float(i) / 5.);
          vec2 offset = vec2(cos(angle), sin(angle)) * uTexel * clamp(radius / z, .65, 8.);
          float left = (z - far(texture2D(tDepth, vUv - offset).x)) * .15;
          float right = (z - far(texture2D(tDepth, vUv + offset).x)) * .15;
          vec2 delta = vec2(left, right);
          vec2 weight = 1. - smoothstep(.12, .45, abs(delta));
          float ridge = dot(clamp(delta, -.14, .14), weight);
          occlusion += smoothstep(.003, .055, ridge);
        }
      }
      fog.a *= 1. - occlusion * .083 * (1. - smoothstep(80., 135., z));
      vec3 sharp = texture2D(tScene,vUv).rgb;
      if(uFocus > 0.) {
        float radius = min(4., abs(1.-uFocus/(z*.15))*3.);
        for(int i=0;i<12;i++){
          float a = float(i)*2.4;
          sharp += texture2D(tScene,vUv+uTexel*radius*sqrt(float(i+1)/12.)*vec2(cos(a),sin(a))).rgb;
        }
        sharp /= 13.;
      }
      // Soften fine outlines gradually. Reject foreground samples to avoid
      // dragging a nearby branch across distant wildlife, and leave the sky alone.
      float metres = .15 / (1. - depth * (1. - .15/3000.));
      float softness = smoothstep(14., 68., metres) * (1. - smoothstep(180., 300., metres));
      if (softness > 0. && (uFocus <= 0. || abs(1.-uFocus/metres) < .12)) {
        vec3 neighbours = vec3(0.);
        float total = 0.;
        for (int i = 0; i < 4; i++) {
          vec2 offset = vec2(float(i & 1), float(i >> 1)) * 2. - 1.;
          vec2 uv = vUv + offset * uTexel * .39;
          float w = smoothstep(.48, .85, far(texture2D(tDepth, uv).x) / z);
          neighbours += w * min(texture2D(tScene, uv).rgb, 1.5);
          total += w;
        }
        sharp = mix(sharp, neighbours / max(total, .001), .48 * softness * step(.01, total));
      }
      gl_FragColor = vec4(min(sharp, 8.) * fog.a + fog.rgb, 1.); // the sun's disc is thousands bright: unclamped, bloom flashes the frame
    }`,
}

const Lens = {
  uniforms: { tDiffuse: { value: null }, uTime, uDay },
  vertexShader: Air.vertexShader,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime, uDay; varying vec2 vUv;
    float luma(vec3 c) { return dot(c, vec3(.299, .587, .114)); }
    // Mist is laid over by depth, one depth to a pixel, which undoes the smoothing of edges against a bright sky.
    // Find each edge in the finished picture, walk along it both ways, and blend by how near its end lies.
    vec3 smoothed(vec2 uv) {
      vec2 px = 1. / vec2(textureSize(tDiffuse, 0));
      vec3 m = texture2D(tDiffuse, uv).rgb;
      float M = luma(m), N = luma(texture2D(tDiffuse, uv + vec2(0., px.y)).rgb), S = luma(texture2D(tDiffuse, uv - vec2(0., px.y)).rgb), E = luma(texture2D(tDiffuse, uv + vec2(px.x, 0.)).rgb), W = luma(texture2D(tDiffuse, uv - vec2(px.x, 0.)).rgb);
      float high = max(M, max(max(N, S), max(E, W))), low = min(M, min(min(N, S), min(E, W))), range = high - low;
      if (range < max(.05, high * .14)) return m;
      float ne = luma(texture2D(tDiffuse, uv + px).rgb), sw = luma(texture2D(tDiffuse, uv - px).rgb), nw = luma(texture2D(tDiffuse, uv + vec2(-px.x, px.y)).rgb), se = luma(texture2D(tDiffuse, uv + vec2(px.x, -px.y)).rgb);
      float across = abs(nw + sw - 2. * W) + 2. * abs(N + S - 2. * M) + abs(ne + se - 2. * E), down = abs(nw + ne - 2. * N) + 2. * abs(W + E - 2. * M) + abs(sw + se - 2. * S);
      bool flat_ = across >= down;
      float a = flat_ ? S : W, b = flat_ ? N : E, ga = abs(a - M), gb = abs(b - M), step_ = flat_ ? px.y : px.x;
      if (ga >= gb) step_ = -step_;
      float mean = .5 * (M + (ga >= gb ? a : b)), steep = .25 * max(ga, gb);
      vec2 on = uv + (flat_ ? vec2(0., step_ * .5) : vec2(step_ * .5, 0.)), along = flat_ ? vec2(px.x, 0.) : vec2(0., px.y), p = on, q = on;
      float dp = 0., dq = 0., stride = 1.; bool pd = false, qd = false;
      for (int i = 0; i < 7; i++) {
        if (!pd) { p += along * stride; dp = luma(texture2D(tDiffuse, p).rgb) - mean; pd = abs(dp) >= steep; }
        if (!qd) { q -= along * stride; dq = luma(texture2D(tDiffuse, q).rgb) - mean; qd = abs(dq) >= steep; }
        if (pd && qd) break;
        stride = i < 2 ? 1. : i < 4 ? 2. : 4.;
      }
      float lp = flat_ ? p.x - uv.x : p.y - uv.y, lq = flat_ ? uv.x - q.x : uv.y - q.y;
      bool shorter = lp < lq; float end = shorter ? dp : dq;
      float shift = (M - mean < 0.) != (end < 0.) ? .5 - min(lp, lq) / (lp + lq) : 0.;
      float blend = clamp(abs((2. * (N + S + E + W) + ne + nw + se + sw) / 12. - M) / range, 0., 1.);
      blend = blend * blend * (3. - 2. * blend); shift = max(shift, blend * blend * .55);
      return texture2D(tDiffuse, uv + (flat_ ? vec2(0., shift * step_) : vec2(shift * step_, 0.))).rgb;
    }
    void main() {
      vec2 c = vUv - .5; float r = dot(c, c);
      vec3 col = smoothed(vUv);
      vec2 fringe = c * r * .002;
      col.r += texture2D(tDiffuse, vUv - fringe).r - texture2D(tDiffuse, vUv).r; col.b += texture2D(tDiffuse, vUv + fringe).b - texture2D(tDiffuse, vUv).b;
      col = mix(vec3(dot(col, vec3(.3, .6, .1))), col, 1.22);
      col = mix(col, col * col * (3. - 2. * col), .6);
      float lightness = dot(col, vec3(.25, .65, .1));
      col *= mix(vec3(.76, .95, 1.03), vec3(1.12, 1.025, .87), smoothstep(.17, .78, lightness));                                                        // grade
      col = max(vec3(0.), (col - .21) * (1. + .12 * uDay) + .21);
      col *= (1. - r * .63) * mix(vec3(.72, .92, 1.14), vec3(1.), uDay);                                                                                                             // vignette
      col += (fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 91., vec2(12.9898, 78.233))) * 43758.5453) - .5) * .012;                // grain
      gl_FragColor = vec4(col, 1.);
    }`,
}

const grain = () => {
  const n = 32, t = new THREE.Data3DTexture(new Uint8Array(n ** 3).map((_, i) => hash(i, 5, 77) * 256), n, n, n)
  t.format = THREE.RedFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping
  t.unpackAlignment = 1; t.needsUpdate = true
  return t
}

export function post(renderer, scene, camera, sun, world, balanced) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2()), half = () => [Math.ceil(size.x / 2), Math.ceil(size.y / 2)]
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: balanced ? 0 : 4, depthTexture: new THREE.DepthTexture(size.x, size.y) })
  const mist = new THREE.WebGLRenderTarget(...half(), { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })
  const settled = mist.clone()
  // Read only a reticle-sized patch after depth testing, foliage cutouts and mist.
  const target = new THREE.WebGLRenderTarget(crop, crop, { depthBuffer: false })
  const finder = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { sceneColor: {value:rt.texture}, air: {value:settled.texture} },
    vertexShader: Fog.vertexShader,
    fragmentShader: `uniform sampler2D sceneColor, air; varying vec2 vUv;
      void main() {
        vec2 size = vec2(textureSize(sceneColor, 0));
        vec2 uv = .5 + (vUv-.5)*.075*size.y/size;
        // Never interpolate neighbouring IDs. Fog alpha is the light transmitted.
        float tag = texelFetch(sceneColor, ivec2(uv*size), 0).a/16.;
        float id = 0.;
        if (abs(tag) > 1536. && texture2D(air, uv).a > .22)
          id = round(tag < 0. ? -tag - 1536. : tag - 1024.);
        gl_FragColor = vec4(mod(id,256.),floor(id/256.),0.,255.)/255.;
      }`,
  }))
  let pending = false, revision = 0
  const pixels = new Uint8Array(crop*crop*4), preview = new Uint8Array(pixels.length)
  function sight(report, immediate) {
    if (pending && !immediate) return
    const version = ++revision
    renderer.setRenderTarget(target)
    finder.render(renderer)
    renderer.setRenderTarget(null)
    if (immediate) {
      renderer.readRenderTargetPixels(target,0,0,crop,crop,pixels)
      report(world.identify(camera, world.wildlife[visibleAnimal(pixels)]))
      return
    }
    const animals = world.wildlife.slice()
    pending = true
    renderer.readRenderTargetPixelsAsync(target,0,0,crop,crop,preview)
      .then(data => {
        if (version === revision) report(world.identify(camera, animals[visibleAnimal(data)]))
      }).finally(() => { pending = false })
  }
  const fog = new FullScreenQuad(new THREE.ShaderMaterial(Fog)), u = fog.material.uniforms
  const composer = new EffectComposer(renderer), air = new ShaderPass(Air), a = air.uniforms
  const bloom = new UnrealBloomPass(size, .22, .52, 1.85), sized = bloom.setSize.bind(bloom), pick = bloom.materialHighPassFilter
  pick.fragmentShader = pick.fragmentShader.replace('gl_FragColor = mix( outputColor, texel, alpha );', 'gl_FragColor = vec4(texel.rgb * max(0., 1. - luminosityThreshold / max(v, 1e-4)), 1.);') // glow only by what exceeds the threshold: passed whole, an open sky veils the frame
  bloom.setSize = (w, h) => sized(w / 2, h / 2) // a glow has no detail to lose
  composer.addPass(air)
  composer.addPass(bloom)
  composer.addPass(new OutputPass())
  const lens = new ShaderPass(Lens)
  composer.addPass(lens)
  a.tScene.value = rt.texture; a.tDepth.value = u.tDepth.value = rt.depthTexture; a.tFog.value = settled.texture
  const settle = new FullScreenQuad(new THREE.ShaderMaterial(Settle))
  settle.material.uniforms.tFog.value = mist.texture; settle.material.uniforms.tDepth.value = rt.depthTexture
  Object.assign(u, { tNoise: { value: grain() }, tTerrain: { value: world.terrain }, uTerrainGrid: { value: world.terrainGrid }, uTime, uMist, uWet, uSun: { value: SUN }, uSunCol: { value: SUN_COLOR }, uFog: { value: FOG } }) // a material copies its uniforms: share the live ones
  Object.assign(lens.uniforms, { uTime, uDay })
  renderer.shadowMap.autoUpdate = false
  let frame = 0
  const fit = (w, h) => { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); renderer.getDrawingBufferSize(size); uTall.value = size.y; rt.setSize(size.x, size.y); mist.setSize(...half()); settled.setSize(...half()); a.uTexel.value.set(1 / mist.width, 1 / mist.height) }
  fit(innerWidth, innerHeight)
  return {
    resize: fit, sight,
    render(t, ground, open, focus) { // open: how much of a clearing we stand in; sun burns the mist off there
      a.uFocus.value = focus
      uTime.value = t
      uSunView.value.copy(SUN).transformDirection(camera.matrixWorldInverse)
      renderer.shadowMap.needsUpdate = frame++ % (balanced ? 3 : 2) == 0
      renderer.setRenderTarget(rt); renderer.render(scene, camera)
      u.tShadow.value = sun.shadow.map.depthTexture; u.uShadow.value.copy(sun.shadow.matrix)
      u.uInvProj.value.copy(camera.projectionMatrixInverse); u.uCamWorld.value.copy(camera.matrixWorld)
      u.uCam.value.copy(camera.position); u.uGround.value = ground; u.uOpen.value = open
      renderer.setRenderTarget(mist); fog.render(renderer)
      renderer.setRenderTarget(settled); settle.render(renderer); renderer.setRenderTarget(null)
      composer.render()
    },
  }
}
