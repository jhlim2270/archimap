# 바깥 3D 모델(GLB)

`tools/kit.html`(www.archimap4.com/tools/kit.html)에서 받은 제작 키트로 만든 `.glb` 파일을 이 폴더에 올립니다.

- 파일 이름은 키트 폴더 이름(= 장소 id)과 같게: 예) `lotte.glb`
- 단위 미터, 위쪽 +Y, 원점 = 평면도의 파란 +(바닥 높이), -Z = 북쪽, +X = 동쪽
- 삼각형 5만 개 · 텍스처 2048px 이하, 땅·나무·사람 없이

GLB 를 올리면 `manifest.json` 에 `{"id":"lotte","file":"lotte.glb"}` 처럼 등록하고, 3D 모형과 구도 미리보기가
기존 모형 대신 이 GLB 를 실측 윤곽 자리에 세우도록 연결합니다(가까이 갈 때만 불러오기). 필요하면 `rot`(도) · `scale` · `y`(m)로 미세 조정해요.
