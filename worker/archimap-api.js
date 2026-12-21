// archimap 건축물대장 중계 서버 (Cloudflare Worker)
// 공공데이터포털 인증키와 브이월드 키는 이 파일에 적지 않고, Cloudflare의 비밀 값으로 넣습니다.
//   DATA_GO_KR_KEY : 공공데이터포털 일반 인증키(Decoding) — citymap4-api 에 넣은 것과 같은 키
//   VWORLD_KEY     : 브이월드 오픈API 인증키 — citymap4-api 에 넣은 것과 같은 키(등록 도메인 www.citymap4.com 으로 요청합니다)
// 주소
//   /bld?lat=37.5126&lng=127.1025   좌표가 놓인 필지(없으면 둘레 60 m 안 필지)를 브이월드 연속지적도로 찾아
//                                   국토교통부 건축물대장 표제부(BldRgstHubService/getBrTitleInfo)를 돌려줍니다.
//   /bld?pnu=1171010100100290000    필지 고유번호(19자리)로 바로 찾습니다.
// 돌려주는 값: { pnu, addr, items: [{ name, dong, main, purps, grnd, ugrnd, heit, tot, arch, use, road }] }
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
    if (kind !== 'bld') return json({ error: '주소는 /bld?lat=…&lng=… 또는 /bld?pnu=… 입니다' }, 404);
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
      try { cands = await parcels(env, lat, lng); } catch (e) { return json({ error: '브이월드 연속지적도를 읽지 못했습니다', detail: String(e && e.message || e) }, 502); }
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
    const q = 'https://api.vworld.kr/req/data?service=data&version=2.0&request=GetFeature&format=json&errorformat=json&size=100&page=1&data=LP_PA_CBND_BUBUN' +
      '&geometry=true&attribute=true&crs=EPSG:4326&geomFilter=' + encodeURIComponent(filter) + '&key=' + encodeURIComponent(env.VWORLD_KEY) + '&domain=' + encodeURIComponent('https://www.citymap4.com');
    const r = await fetch(q, { headers: { Referer: 'https://www.citymap4.com/' } }), j = await r.json(), s = j && j.response;
    if (!s || s.status === 'ERROR') throw new Error((s && s.error && s.error.text) || 'vworld error');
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
