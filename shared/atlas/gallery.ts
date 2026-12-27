import * as T from 'three';

// Cache only immutable CPU data across contexts. Each renderer owns its uploads.
let studio: Uint8Array | undefined;
let mineral: Uint8Array | undefined;

function bakeStudio() {
  // Prefiltered studio in sphere-map coordinates. Separate channels for the
  // overhead strip, far softbox and ceiling bounce allow runtime relighting.
  const data = new Uint8Array(128 * 128 * 4);
  for (let i = 0; i < 128 * 128; i++) {
    const x = ((i % 128) - 63.5) / 64;
    const y = ((i >> 7) - 63.5) / 64;
    const z = Math.sqrt(Math.max(0, 1 - x*x - y*y));
    const rx = 2*x*z, ry = 2*y*z, rz = 2*z*z - 1;
    const key = Math.max(0, -0.78*rx + 0.58*ry + 0.23*rz);
    const side = Math.max(0, 0.86*rx + 0.14*ry - 0.49*rz);
    data[4*i] = Math.round(255 * (0.37 * key**6 + 0.63 * key**24 * Math.exp(-13*(rz-0.23)**2)));
    data[4*i+1] = Math.round(255 * side**8 * Math.exp(-13*(rz+0.49)**2));
    data[4*i+2] = Math.round(255 * Math.max(0, ry)**7);
    data[4*i+3] = 255;
  }
  return data;
}

function bakeMineral() {
  const data = new Uint8Array(64 ** 3);
  let seed = 13471;
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = seed >>> 24;
  }
  return data;
}

export function galleryMaps() {
  const room = new T.DataTexture(studio ??= bakeStudio(), 128, 128);
  const rock = new T.Data3DTexture(mineral ??= bakeMineral(), 64, 64, 64);
  rock.format = T.RedFormat;
  rock.wrapS = rock.wrapT = rock.wrapR = T.RepeatWrapping;
  for (const map of [room, rock]) {
    map.generateMipmaps = true;
    map.minFilter = T.LinearMipmapLinearFilter;
    map.magFilter = T.LinearFilter;
    map.needsUpdate = true;
  }
  return {
    uniforms: { gallery: { value: room }, mineral: { value: rock } },
    dispose() { room.dispose(); rock.dispose(); },
  };
}

export const gallerySurface = `
  vec3 n = normalize(normalV);
  float isStudio = step(0.5, studioShare);
  float rgh = mix(surfaceRoughness, 0.5, isStudio);
  // Cut across tilted mineral beds. All frequencies are in object space.
  vec3 bed = vec3(vObjPos.x, dot(vObjPos, vec3(0.44, 1., -0.31)), vObjPos.z);
  bed.y += 0.048 * vnoise3(vObjPos * 9.) + 0.012 * vnoise3(vObjPos * 42.);
  float layer = vnoise3(bed * vec3(36., 123., 39.));
  float stoneFine = vnoise3(vObjPos * 177.);
  float grain = vnoise3(vObjPos * 338. + 2.7);
  float pore = smoothstep(0.795, 0.97, grain + 0.12 * (stoneFine - 0.5));
  float stoneTex = (0.85 + 0.30 * layer + 0.25 * (stoneFine - 0.5)) * (1. - 0.32 * pore);
  float height = 0.036 * layer + 0.065 * stoneFine + 0.024 * grain - 0.048 * pore;
  vec3 grainN = normalize(n - vec3(dFdx(height), dFdy(height), 0.) * (0.48 + rgh));
  float facing = clamp(grainN.z, 0., 1.);
  float fresnel = pow(1. - facing, 3.);
  vec3 keyDir = normalize(vec3(-0.74, 0.83, 0.38));
  vec3 rimDir = normalize(vec3(0.92, 0.30, -0.44));
  float keyWrap = max(0., dot(grainN, keyDir));
  float backRim = pow(max(0., dot(grainN, rimDir)), 3.);
  vec3 panels = texture2D(gallery, grainN.xy * 0.5 + 0.5).rgb;
  vec3 keyTint = mix(vec3(1.), baseTint, 0.24);
  vec3 edgeTint = mix(vec3(0.93, 0.97, 1.05), baseTint, 0.78);
  float polish = (1.24 - 0.55*rgh + 0.44*(layer - 0.5) + 0.29*(stoneFine - 0.5)) * (1. - 0.45*pore);
  float roughSpec = panels.r * polish;
  float rightContour = smoothstep(-0.3, 0.7, grainN.x);
  float floorLight = mix(0.019, 0.006, surfaceContrast);
  vec3 diffuse = vec3(0.88, 0.94, 1.) * (floorLight + 0.005 * (grainN.y + 1.) + keyTint * 0.055 * keyWrap * keyWrap);
  vec3 reflections = keyTint * (0.17 * roughSpec + 0.048 * panels.b * polish)
    + edgeTint * (0.24 * panels.g * polish + 0.12 * backRim + 0.045 * fresnel);
  vec3 surface = (diffuse * stoneTex + reflections) * vOcclusion;
`;
