# archimap-api (Cloudflare Worker)

장소 카드의 **건축물대장** 칸이 쓰는 중계 서버예요. 좌표로 필지를 찾고(브이월드 연속지적도), 그 필지의 국토교통부 건축물대장 표제부를 돌려줘요.

## 올리는 법 (한 번만)
1. Cloudflare 대시보드 → Workers & Pages → Create → Worker. 이름을 **archimap-api** 로 만들어요.
   (주소가 `https://archimap-api.a01092721729.workers.dev/` 가 되어야 사이트가 바로 씁니다. 다른 이름이면 index.html 의 `BLD_URL` 을 바꿔 주세요.)
2. Edit code 에 `archimap-api.js` 내용을 붙여넣고 Deploy.
3. Settings → Variables and Secrets 에서 **Secret** 두 개를 넣어요(채팅에 붙여넣지 마세요).
   - `DATA_GO_KR_KEY` : citymap4-api 에 넣은 공공데이터포털 일반 인증키(Decoding)
   - `VWORLD_KEY` : citymap4-api 에 넣은 브이월드 키
4. 확인: `https://archimap-api.a01092721729.workers.dev/bld?lat=37.5126&lng=127.1025` 에 롯데월드타워 정보가 나오면 끝.

공공데이터포털에서 **건축HUB 건축물대장정보 서비스** 활용 신청이 승인된 키여야 해요(citymap4 에서 이미 쓰는 키라면 그대로 됩니다).
