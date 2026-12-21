import { width as crop, visibleAnimal } from './reticle.js'
// Everything about light: surfaces, sun and sky, then the air itself (mist, shafts, motes) and the lens.
import * as THREE from 'three'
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
    s.vertexShader = (flap ? 'attribute float perched;\n' : '') + 'uniform float uTime, uWet, uSpeed, uWind;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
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
      float span = abs(position.x), ph = uTime * uv.y + instanceColor.r * 60.; // a flyer's uv holds its beat: swing, rate. A bird's swing is negative: it flaps in bursts, tips trailing, and glides between
      ${flap ? `if (uv.x != 0.) {
        float beat = uv.x > 0. ? uv.x * (.44 + sin(ph)) :
          -uv.x * mix(.18, sin(ph) + span*.85*sin(ph-1.), smoothstep(-.3,.3,sin(uTime*.8+instanceColor.g*50.)));
        transformed.x *= cos(beat);
        transformed.y += span * sin(beat);
        vec3 folded = vec3(sign(position.x)*(.02 + .05*span), .03*position.z + .02 - .06*span, position.z*.46 - span*.49);
        transformed = mix(transformed, folded, perched);
      }` : ''}
      #endif`)
    s.fragmentShader = 'uniform vec3 uSunView, uSunCol;\n' + s.fragmentShader
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.directDiffuse += diffuseColor.rgb * uSunCol * pow(max(dot(normalize(-vViewPosition), uSunView), 0.), 3.) * ${glow.toFixed(2)};`)
  }
  return m
}

// rigged(): legs swing and necks bend in the vertex shader. limb says how each vertex is hung, pose (per animal) says where its stride is.
function rigged(m, lit) {
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uDay, uTall, uTime })
    s.vertexShader = `attribute vec4 limb, pose; attribute vec3 steering; attribute vec2 feed; uniform float uDay, uTall, uTime; varying vec4 vCoat; varying float vGlint; // pose: stride, how hard it steps, neck drop, 0 walking to 1 bounding
      void rig(inout vec3 p, inout vec3 n) {
        float cycle = uTime * 2.4 + instanceMatrix[3].x * .38 + instanceMatrix[3].z * .17;
        // The shoulders take weight alternately. Keep the hooves planted.
        float shoulder = (1.-smoothstep(.0,.38,limb.x))*pose.y;
        p.y += shoulder*.012*sin(pose.x*2.);
        p.x += shoulder*.009*cos(pose.x);
        p.y -= feed.x * max(0.,p.z)*.07*smoothstep(.0,.26,p.y);
        if (limb.x>0. && limb.w>0.) p.x *= 1.+.33*feed.y*limb.x;
        // Only tails store a negative length. A hip can have zero weight and a positive gait phase.
        if (limb.z < 0.) {
          float tip = -limb.z * limb.y * limb.y;
          p.x += tip * (.18 * sin(cycle - limb.y) + .12 * pose.y * sin(pose.x));
          p.y += tip * (limb.w * pose.w + .035 * sin(cycle * .71));
        } else if (limb.x > 0.) {
          // Four separate footfalls. Hold the hoof down for 60% of a cycle, then
          // return it along a cubic with matching velocity at lift-off and touchdown.
          float phase = fract((pose.x + limb.y) / 6.283185);
          float u = clamp((phase - .6) / .4, 0., 1.);
          float stride = 1. - (phase - smoothstep(0., 1., u)) / .3;
          float lift = 16. * u*u * (1.-u)*(1.-u);
          float weight = smoothstep(0., .15, limb.x) * limb.x;
          float height = limb.z * 1.2;
          vec2 travel = vec2(limb.w, -p.x) * steering.z / (.55 * height);
          travel.y += steering.y;
          vec2 walk = travel * (.32 * height * stride);
          // Offset the two sides slightly in a bound. Blend positions, not phase angles.
          float ph = pose.x + (limb.w > 0. ? 2.5 : 0.) + (limb.y > 3. ? .32 : 0.);
          float tuck = max(0., cos(ph));
          // Shorten the inward sweep so the fore and hind hooves clear each other.
          float swing = sin(ph);
          float reach = .47 + .12 * sign(limb.w) * swing;
          vec2 bound = vec2(0., reach * height * swing * pose.y);
          p.xz += weight * mix(walk, bound, pose.w);
          float raise = mix(.135 * lift, .27 * tuck + .12 * swing*swing, pose.w);
          p.y += weight * height * raise * pose.y;
          float knee = 4. * limb.x * (1.-limb.x);
          p.z += knee*knee * height * raise * (limb.w > 0. ? .72 : -.62) * pose.y;
        } else if (limb.x < 0.) { // the neck curls through its lower two fifths, as an arc from where it is rooted in the chest, and the rest of it stays straight
          // Independent, brief ear flicks, weighted from base to tip.
          float twitch = pow(max(0., sin(cycle + sign(p.x) * 1.7)), 16.);
          if (limb.x < -3.5) {
            float chew = mix(sin(cycle*3.3), sin(cycle*4.8), feed.y);
            p.y -= uv.y*mix(.002, .018*(1.+chew), feed.x);
          } else p.z -= uv.y * .12 * twitch * max(0., -limb.x - 2.);
          float u = min(-limb.x, 1.), th = pose.z, k = th / .4, ub = min(u, .4), a0 = limb.y;
          vec2 bow = abs(th) < .001 ? vec2(sin(a0), cos(a0)) * ub : vec2(cos(a0 - k * ub) - cos(a0), sin(a0) - sin(a0 - k * ub)) / k;
          vec2 tip = abs(th) < .001 ? vec2(sin(a0), cos(a0)) * .4 : vec2(cos(a0 - th) - cos(a0), sin(a0) - sin(a0 - th)) / k;
          vec2 r = p.yz - limb.zw - vec2(sin(a0), cos(a0)) * u * uv.y; float c = cos(k * ub), s = sin(k * ub);
          p.yz = limb.zw + (bow + vec2(sin(a0 - th), cos(a0 - th)) * (u - ub)) * uv.y + vec2(r.x * c - r.y * s, r.x * s + r.y * c); n.yz = vec2(n.y * c - n.z * s, n.y * s + n.z * c);
          if (limb.x < -1.5) { // the head hangs from the neck's end, and tips back half of what the neck drops
            vec2 end = limb.zw + (tip + vec2(sin(a0 - th), cos(a0 - th)) * .6) * uv.y; c = cos(-.5 * th); s = sin(-.5 * th); r = p.yz - end;
            p.yz = end + vec2(r.x * c - r.y * s, r.x * s + r.y * c); n.yz = vec2(n.y * c - n.z * s, n.y * s + n.z * c);
          }
          float yaw = steering.x * smoothstep(0., .8, u);
          mat2 turn = mat2(cos(yaw), -sin(yaw), sin(yaw), cos(yaw));
          vec2 pivot = vec2(0., limb.w);
          p.xz = pivot + turn * (p.xz - pivot);
          n.xz = turn * n.xz;
        }
      }\n` + s.vertexShader.replace('#include <begin_vertex>', lit ? 'vec3 transformed = rigged; vCoat = vec4(position, uv.x);' : 'vec3 transformed = position, none = vec3(0.); rig(transformed, none);')
      .replace('#include <beginnormal_vertex>', `vec3 objectNormal = normal, rigged = position;
        ${lit ? `vec3 toMe = cameraPosition - instanceMatrix[3].xyz; // an eye only throws light back at night, with the head up and turned straight at whoever is looking
        vGlint = (1. - uDay) * (1. - uDay) * smoothstep(.85, .97, dot(normalize(instanceMatrix[2].xyz * cos(steering.x) + instanceMatrix[0].xyz * sin(steering.x)), normalize(toMe))) * smoothstep(.7, .2, pose.z);
        if (uv.x < 0.) rigged += normal * vGlint * clamp(2.6 * length(toMe) / (projectionMatrix[1].y * uTall) + .17 * (uv.x + 1.), 0., -.4 * (uv.x + 1.)); // and far off it stays a pixel or two across, though never so swollen that the pair run together` : ''}
        rig(rigged, objectNormal);`)
    if (lit) s.fragmentShader = `varying vec4 vCoat; varying float vGlint;
      float fh(vec3 p) { p = fract(p * .3183099 + .1) * 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float fn(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); vec2 e = vec2(0., 1.);
        return mix(mix(mix(fh(i), fh(i + e.yxx), f.x), mix(fh(i + e.xyx), fh(i + e.yyx), f.x), f.y), mix(mix(fh(i + e.xxy), fh(i + e.yxy), f.x), mix(fh(i + e.xyy), fh(i + e.yyy), f.x), f.y), f.z); }\n` +
      s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        vec3 glint = diffuseColor.rgb * step(vCoat.w, -.5); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.012, .01, .01), step(vCoat.w, -.5));
        diffuseColor.rgb *= .75 + .33 * fn(vCoat.xyz * vec3(105., 77., 31.)) + .17 * fn(vCoat.xyz * 12.);                                                      // the coat is never one flat colour
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.9, .82, .66), max(vCoat.w, 0.) * smoothstep(.63, .68, fn(vCoat.xyz * vec3(60., 60., 44.)))); // a fawn's dapples`)
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += glint * 1.2 * vGlint * pow(max(normalize(vNormal).z, 0.), 2.); // brightest at the middle of the eye, gone at its rim: a glint, not a lamp')
  }
  return m
}

export function materials(renderer) {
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
          ${name === 'leaf' ? `if(vMapUv.x<.5 || vMapUv.y>.5) {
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
          ${['wing','fur','fungus'].includes(name) ? '' : `float upwards = (vec4(normal,0.)*viewMatrix).y;
          float snow = smoothstep(.12,.84,upwards+.14*sin(vSite.x*5.+vSite.z*3.));
          float crust = sin(vSite.z*2.37+sin(vSite.x*4.7))+sin(vSite.x*1.1+vSite.z*.65);
          float cover = smoothstep(.0,1.,uWinter+(crust*.65)*(1.-uWinter)*uWinter);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.74,.84,.94), snow*cover*.96);`}`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .28, .72 * uDamp);') }
    if (name === 'wing' || name === 'fur') {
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
    leaf: organic(std({ ...two, alphaTest: .45, roughness: .95 }, 'sprigs'), { sway: '1.', glow: .5 }),
    blade: organic(std({ ...two, roughness: 1 }), { sway: 'position.y * 3.', glow: .12 }),
    wing: organic(std({ ...two }), { flap: 1 }),
    fur: Object.assign(rigged(std({ roughness: 1 }), 1), { shade: rigged(new THREE.MeshDepthMaterial()) }),
  }
  for (const k in all) wet(all[k], k)
  return all
}

// ---------------------------------------------------------------- sun, moon and sky
// Returns the clock: give it the hour, how hard it rains and where the walker stands; it sets every light and says how much day there is.
export function light(scene, renderer) {
  const sun = new THREE.DirectionalLight(0, 5.5), s = sun.shadow
  sun.color = SUN_COLOR
  s.radius = 1.65
  s.mapSize.setScalar(4096); s.bias = -.0005; s.normalBias = .06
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
    uDamp.value = Math.max(state.damp, .42 * sat(1-Math.abs(hour-6.8)/2))
    uSpeed.value = Math.min(7,state.speed)
    uWind.value = state.wind
    const a = (hour - 6) / 12 * Math.PI
    // Rotate the solar arc across the trail. Morning light comes through the trees ahead.
    const east = Math.cos(a), south = .7 * Math.sin(a)
    S.set(.73 * east - .683 * south, .72 * Math.sin(a), -.683 * east - .73 * south).normalize()                    // sunrise at six, 46 degrees up at noon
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
    uShadow: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() }, uSun: { value: SUN }, uSunCol: { value: SUN_COLOR }, uFog: { value: FOG }, uTime, uGround: { value: 0 }, uOpen: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `
    uniform sampler2D tTerrain; uniform vec3 uTerrainGrid;
    uniform sampler2D tDepth; uniform sampler2DShadow tShadow; uniform mat4 uInvProj, uCamWorld, uShadow;
    uniform vec3 uCam, uSun, uSunCol, uFog; uniform float uTime, uGround, uOpen, uMist, uWet; varying vec2 vUv;
    float h3(vec3 p) { p = fract(p * .3183099 + .1) * 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float n3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); vec2 e = vec2(0., 1.);
      return mix(mix(mix(h3(i), h3(i + e.yxx), f.x), mix(h3(i + e.xyx), h3(i + e.yyx), f.x), f.y),
                 mix(mix(h3(i + e.xxy), h3(i + e.yxy), f.x), mix(h3(i + e.xyy), h3(i + e.yyy), f.x), f.y), f.z); }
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
      for (int i = 0; i < 30; i++) {
        float s1 = len * pow((float(i) + 1.) / 30., 1.8), s = mix(s0, s1, jit);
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
    void main() {
      vec2 c = vUv - .5; float r = dot(c, c);
      vec3 col = vec3(texture2D(tDiffuse, vUv - c * r * .002).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv + c * r * .002).b); // fringing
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

export function post(renderer, scene, camera, sun, world) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2()), half = () => [Math.ceil(size.x / 2), Math.ceil(size.y / 2)]
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(size.x, size.y) })
  const mist = new THREE.WebGLRenderTarget(...half(), { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })
  // Read only a reticle-sized patch after depth testing, foliage cutouts and mist.
  const target = new THREE.WebGLRenderTarget(crop, crop, { depthBuffer: false })
  const finder = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { sceneColor: {value:rt.texture}, air: {value:mist.texture} },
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
  a.tScene.value = rt.texture; a.tDepth.value = u.tDepth.value = rt.depthTexture; a.tFog.value = mist.texture
  Object.assign(u, { tTerrain: { value: world.terrain }, uTerrainGrid: { value: world.terrainGrid }, uTime, uMist, uWet, uSun: { value: SUN }, uSunCol: { value: SUN_COLOR }, uFog: { value: FOG } }) // a material copies its uniforms: share the live ones
  Object.assign(lens.uniforms, { uTime, uDay })
  renderer.shadowMap.autoUpdate = false
  let frame = 0
  const fit = (w, h) => { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); renderer.getDrawingBufferSize(size); uTall.value = size.y; rt.setSize(size.x, size.y); mist.setSize(...half()); a.uTexel.value.set(1 / mist.width, 1 / mist.height) }
  fit(innerWidth, innerHeight)
  return {
    resize: fit, sight,
    render(t, ground, open, focus) { // open: how much of a clearing we stand in; sun burns the mist off there
      a.uFocus.value = focus
      uTime.value = t
      uSunView.value.copy(SUN).transformDirection(camera.matrixWorldInverse)
      renderer.shadowMap.needsUpdate = frame++ % 2 == 0 // shadows move slowly: draw their map every other frame
      renderer.setRenderTarget(rt); renderer.render(scene, camera)
      u.tShadow.value = sun.shadow.map.depthTexture; u.uShadow.value.copy(sun.shadow.matrix)
      u.uInvProj.value.copy(camera.projectionMatrixInverse); u.uCamWorld.value.copy(camera.matrixWorld)
      u.uCam.value.copy(camera.position); u.uGround.value = ground; u.uOpen.value = open
      renderer.setRenderTarget(mist); fog.render(renderer); renderer.setRenderTarget(null)
      composer.render()
    },
  }
}
