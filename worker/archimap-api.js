// archimap 건축물대장 중계 서버 (Cloudflare Worker)
// 공공데이터포털 인증키와 브이월드 키는 이 파일에 적지 않고, Cloudflare의 비밀 값으로 넣습니다.
//   DATA_GO_KR_KEY : 공공데이터포털 일반 인증키(Decoding) — citymap4-api 에 넣은 것과 같은 키
//   VWORLD_KEY     : 브이월드 오픈API 인증키 — citymap4-api 에 넣은 것과 같은 키(등록 도메인 www.citymap4.com 으로 요청합니다)
// 주소
//   /bld?lat=37.5126&lng=127.1025   좌표가 놓인 필지(없으면 둘레 60 m 안 필지)를 브이월드 연속지적도로 찾아
//                                   국토교통부 건축물대장 표제부(BldRgstHubService/getBrTitleInfo)를 돌려줍니다.
//   /bld?pnu=1171010100100290000    필지 고유번호(19자리)로 바로 찾습니다.
//   /foot?lat=…&lng=…&r=80          둘레 r m(최대 200) 안의 브이월드 도로명주소 건물 윤곽(LT_C_SPBD) — 3D 제작 키트의 실측 평면도용
//   /pano?lat=…&lng=…&r=60          둘레의 카카오맵 로드뷰 촬영 지점(사진 경로 · 방향 · 위치 · 날짜) — 키트의 로드뷰 사진용(사진 자체는 브라우저가 받아 자른다)
// 돌려주는 값(/bld): { pnu, addr, items: [{ name, dong, main, purps, grnd, ugrnd, heit, tot, arch, use, road }] }
// 결과는 30일 동안 저장해 두고 다시 씁니다.
const ALLOW = ['https://www.archimap4.com', 'https://archimap4.com', 'https://jhlim2270.github.io'];
const cors = (o) => ({ 'Access-Control-Allow-Origin': ALLOW.includes(o) ? o : ALLOW[0], Vary: 'Origin' });
const tag = (x, n) => { const m = x.match(new RegExp('<' + n + '>([^<]*)</' + n + '>')); return m ? m[1].trim() : ''; };
const num = (s) => { const v = parseFloat(String(s).replace(/,/g, '')); return Number.isNaN(v) ? null : v; };

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url), origin = req.headers.get('Origin') || '';
    if (req.method === 'OPTIONS') return new Response(null, { headers: { ...cors(origin), 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Max-Age': '86400' } });
    const json = (o, status = 200, extra = {}) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...cors(origin), ...extra } });
    const kind = url.pathname.replace(/^\/+|\/+$/g, '');
    if (kind === 'foot' || kind === 'pano') {
      const la = +url.searchParams.get('lat'), ln = +url.searchParams.get('lng'), rr = Math.min(200, Math.max(20, +url.searchParams.get('r') || 80));
      if (!(la > 33 && la < 39 && ln > 124 && ln < 132)) return json({ error: 'lat·lng(한국 안)를 넣어 주세요' }, 400);
      const ck2 = new Request('https://cache.archimap/' + kind + '2/' + la.toFixed(5) + ',' + ln.toFixed(5) + ',' + rr), c2 = caches.default, h2 = await c2.match(ck2);
      if (h2) { const r = new Response(h2.body, h2); for (const [k, v] of Object.entries(cors(origin))) r.headers.set(k, v); return r; }
      let body;
      try { body = kind === 'foot' ? await foot(env, la, ln, rr) : await pano(la, ln, rr); }
      catch (e) { return json({ error: kind === 'foot' ? '브이월드 건물 윤곽을 읽지 못했습니다' : '카카오맵 로드뷰 지점을 읽지 못했습니다', detail: String(e && e.message || e), colo: (req.cf && req.cf.colo) || '' }, 502); }
      const r2 = json(body, 200, { 'Cache-Control': 'public, max-age=' + (kind === 'foot' ? 2592000 : 604800) });
      ctx.waitUntil(c2.put(ck2, r2.clone()));
      return r2;
    }
    if (kind !== 'bld') return json({ error: '주소는 /bld · /foot · /pano 입니다' }, 404);
    if (!env.DATA_GO_KR_KEY) return json({ error: 'Cloudflare에 비밀 값 DATA_GO_KR_KEY가 없습니다' }, 500);
    const pnu = url.searchParams.get('pnu') || '', lat = +url.searchParams.get('lat'), lng = +url.searchParams.get('lng');
    if (!/^\d{19}$/.test(pnu) && !(lat > 33 && lat < 39 && lng > 124 && lng < 132)) return json({ error: 'pnu(19자리) 또는 lat·lng(한국 안)를 넣어 주세요' }, 400);
    const ck = new Request('https://cache.archimap/bld2/' + (pnu || lat.toFixed(5) + ',' + lng.toFixed(5))), cache = caches.default;
    const hit = await cache.match(ck);
    if (hit) { const r = new Response(hit.body, hit); for (const [k, v] of Object.entries(cors(origin))) r.headers.set(k, v); return r; }
    let cands = [];
    if (pnu) cands = [{ pnu, addr: '' }];
    else {
      if (!env.VWORLD_KEY) return json({ error: 'Cloudflare에 비밀 값 VWORLD_KEY가 없습니다' }, 500);
      try { cands = await parcels(env, lat, lng); } catch (e) { return json({ error: '브이월드 연속지적도를 읽지 못했습니다', detail: String(e && e.message || e), colo: (req.cf && req.cf.colo) || '' }, 502); }
    }
    let out = { pnu: cands[0] ? cands[0].pnu : '', addr: cands[0] ? cands[0].addr : '', items: [], tried: 0 };
    for (const c of cands.slice(0, 5)) {
      out.tried++;
      let items;
      try { items = await title(env, c.pnu); } catch (e) { return json({ error: '공공데이터포털이 오류를 돌려줬습니다', detail: String(e && e.message || e) }, 502); }
      if (items.length) { out = { pnu: c.pnu, addr: c.addr, items, tried: out.tried }; break; }
    }
    const res = json(out, 200, { 'Cache-Control': 'public, max-age=2592000' });
    ctx.waitUntil(cache.put(ck, res.clone()));
    return res;
  },
};

// 브이월드 연속지적도(LP_PA_CBND_BUBUN): 좌표가 들어 있는 필지를 먼저, 없으면 둘레 약 60 m 안의 필지를 가까운 순으로
async function parcels(env, lat, lng) {
  const get = async (filter) => {
    const s = await vw(env, 'size=100&page=1&data=LP_PA_CBND_BUBUN&geomFilter=' + encodeURIComponent(filter));
    if (s.status === 'NOT_FOUND') return [];
    return (s.result.featureCollection.features || []).map((f) => ({ pnu: f.properties.pnu, addr: f.properties.addr, geom: f.geometry }));
  };
  const at = await get('POINT(' + lng + ' ' + lat + ')');
  const d = 0.0006, near = await get('BOX(' + (lng - d * 1.25) + ',' + (lat - d) + ',' + (lng + d * 1.25) + ',' + (lat + d) + ')');
  const cen = (g) => { let x = 0, y = 0, n = 0; const walk = (a) => { if (typeof a[0] === 'number') { x += a[0]; y += a[1]; n++; } else a.forEach(walk); }; walk(g.coordinates); return n ? [x / n, y / n] : [lng, lat]; };
  near.forEach((p) => { const c = cen(p.geom); p.d = Math.hypot((c[0] - lng) * 88000, (c[1] - lat) * 111000); });
  near.sort((a, b) => a.d - b.d);
  const seen = new Set(), out = [];
  at.concat(near).forEach((p) => { if (!seen.has(p.pnu)) { seen.add(p.pnu); out.push({ pnu: p.pnu, addr: p.addr }); } });
  return out;
}

// 건축HUB 건축물대장 표제부: 필지 하나의 동별 정보
async function title(env, pnu) {
  const q = 'https://apis.data.go.kr/1613000/BldRgstHubService/getBrTitleInfo?serviceKey=' + encodeURIComponent(env.DATA_GO_KR_KEY) +
    '&sigunguCd=' + pnu.slice(0, 5) + '&bjdongCd=' + pnu.slice(5, 10) + '&platGbCd=' + (pnu[10] === '2' ? '1' : '0') + '&bun=' + pnu.slice(11, 15) + '&ji=' + pnu.slice(15, 19) + '&numOfRows=100&pageNo=1';
  const res = await fetch(q), txt = await res.text(), code = tag(txt, 'resultCode');
  if (!res.ok || (code && !/^0+$/.test(code)) || (!code && !/<items/.test(txt))) throw new Error(tag(txt, 'resultMsg') || tag(txt, 'returnAuthMsg') || String(res.status));
  const items = [];
  for (const m of txt.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const x = m[1];
    items.push({ name: tag(x, 'bldNm'), dong: tag(x, 'dongNm'), main: tag(x, 'mainAtchGbCdNm'), purps: tag(x, 'mainPurpsCdNm'), etc: tag(x, 'etcPurps'),
      grnd: num(tag(x, 'grndFlrCnt')), ugrnd: num(tag(x, 'ugrndFlrCnt')), heit: num(tag(x, 'heit')), tot: num(tag(x, 'totArea')), arch: num(tag(x, 'archArea')),
      use: tag(x, 'useAprDay'), road: tag(x, 'newPlatPlc') || tag(x, 'platPlc') });
  }
  return items;
}

// 브이월드 도로명주소 건물(LT_C_SPBD): 둘레 r m 안의 건물 윤곽(경도·위도)과 이름·층수
async function foot(env, lat, lng, r) {
  if (!env.VWORLD_KEY) throw new Error('Cloudflare에 비밀 값 VWORLD_KEY가 없습니다');
  const dy = r / 111000, dx = r / (111000 * Math.cos(lat * Math.PI / 180)), out = [];
  for (let page = 1; page <= 3; page++) {
    const s = await vw(env, 'size=1000&page=' + page + '&data=LT_C_SPBD&geomFilter=BOX(' + [lng - dx, lat - dy, lng + dx, lat + dy].map((v) => v.toFixed(6)).join(',') + ')');
    if (s.status === 'NOT_FOUND') break;
    for (const f of s.result.featureCollection.features || []) {
      const p = f.properties || {};
      out.push({ id: p.bd_mgt_sn || p.bul_man_no || '', name: p.buld_nm || p.bld_nm || '', dc: p.buld_nm_dc || '', grnd: +(p.gro_flo_co || 0) || null, ugrnd: +(p.und_flo_co || 0) || null, road: [p.rn, p.buld_mnnm, p.buld_slno].filter(Boolean).join(' '), geom: f.geometry });
    }
    if (page >= +((s.page && s.page.total) || 1)) break;
  }
  return { lat, lng, r, count: out.length, buildings: out };
}

// 카카오맵 로드뷰 촬영 지점: 공개 API 가 없어 카카오맵 웹이 쓰는 검색 주소를 부르고, 응답 꼴이 바뀌어도 되도록 사진 경로가 있는 항목을 넓게 찾는다
async function pano(lat, lng, r) {
  const q = 'https://rv.map.kakao.com/roadview-search/v2/nodes?PX=' + lng + '&PY=' + lat + '&RAD=' + r + '&PAGE_SIZE=50&INPUT=wgs&TYPE=w&SERVICE=glpano';
  const res = await fetch(q, { headers: { Referer: 'https://map.kakao.com/', 'User-Agent': 'Mozilla/5.0' } }), txt = await res.text();
  let j; try { j = JSON.parse(txt.replace(/^[^({]*\(|\);?\s*$/g, '')); } catch (e) { throw new Error('응답을 읽지 못함 ' + res.status); }
  const out = [], seen = new Set(), raw = [];
  const walk = (o) => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) { o.forEach(walk); return; }
    const path = o.img_path || o.imgPath || o.path;
    if (typeof path === 'string' && /^\/\d{4}\//.test(path)) {
      const x = +(o.wgsx || o.wgs_x || o.lng || o.lon || o.x || o.wphotox), y = +(o.wgsy || o.wgs_y || o.lat || o.y || o.wphotoy);
      if (!seen.has(path)) { seen.add(path); if (out.length < 2) raw.push(o); out.push({ path, pan: +(o.pan ?? o.Pan ?? o.panAngle ?? o.pan_angle ?? o.direction ?? o.dir ?? o.angle ?? o.heading ?? o.yaw ?? 0), lng: x > 120 && x < 135 ? x : null, lat: y > 30 && y < 45 ? y : null, date: String(o.shot_date || o.shotDate || o.date || '').slice(0, 10), id: o.id || o.panoid || '' }); }
    }
    Object.values(o).forEach(walk);
  };
  walk(j);
  return { lat, lng, r, count: out.length, panos: out, raw };
}

// 브이월드 데이터 API 부르기: https/http · 도메인 값 두 가지를 차례로 시도한다(브이월드가 일부 요청을 끊으면 Cloudflare 가 'error code: 520' 을 돌려준다)
async function vw(env, params) {
  const tries = [], last = {};
  for (const base of ['https://api.vworld.kr', 'http://api.vworld.kr']) for (const dom of ['https://www.citymap4.com', 'www.citymap4.com']) tries.push([base, dom]);
  for (const [base, dom] of tries) {
    const q = base + '/req/data?service=data&version=2.0&request=GetFeature&format=json&errorformat=json&crs=EPSG:4326&geometry=true&attribute=true&' + params +
      '&key=' + encodeURIComponent(env.VWORLD_KEY) + '&domain=' + encodeURIComponent(dom);
    let res, txt = '';
    try { res = await fetch(q, { headers: { Referer: 'https://www.citymap4.com/', 'User-Agent': 'Mozilla/5.0 (compatible; archimap-api)' } }); txt = await res.text(); }
    catch (e) { last.msg = String(e && e.message || e); last.at = base + ' ' + dom; continue; }
    let j; try { j = JSON.parse(txt); } catch (e) { last.msg = 'HTTP ' + res.status + ' ' + txt.slice(0, 120); last.at = base + ' ' + dom; continue; }
    const s = j && j.response;
    if (!s) { last.msg = 'no response ' + txt.slice(0, 120); last.at = base; continue; }
    if (s.status === 'ERROR') { last.msg = (s.error && (s.error.code + ' ' + s.error.text)) || 'ERROR'; last.at = base + ' ' + dom; if (/INCORRECT_KEY|INVALID_KEY|KEY/.test(last.msg) && dom.startsWith('www')) break; continue; }
    return s;
  }
  throw new Error('브이월드: ' + last.msg + ' (' + last.at + ')');
}
