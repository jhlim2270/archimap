# archimap · 건축 사진 지도

서버 프로그램 없이 파일만 올리면 되는 정적 웹사이트예요.

## 올리는 법 (셋 중 하나)

**Netlify (가장 쉬움)**
1. https://app.netlify.com/drop 을 열어요.
2. 이 폴더를 통째로 끌어다 놓아요.
3. 받은 주소의 이름을 Site settings에서 `archimap` 이 들어가게 바꿔요.

**GitHub Pages**
1. GitHub에서 `archimap` 이라는 저장소를 만들어요.
2. 이 폴더 안의 파일을 모두 올려요 (index.html이 맨 위에 있어야 해요).
3. Settings → Pages → Branch를 main으로 고르면 `아이디.github.io/archimap` 로 열려요.

**Cloudflare Pages**
1. Workers & Pages → Create → Pages → Upload assets.
2. 프로젝트 이름을 `archimap` 으로 하고 이 폴더를 올려요.

## 알아둘 것
- 내 컴퓨터에서 미리 보려면 이 폴더에서 `python3 -m http.server` 를 실행하고 http://localhost:8000 을 열어요.
- 행정구역 경계와 글꼴은 인터넷(jsdelivr, unpkg, Google Fonts)에서 불러와요.
- '참고 사진 추가'로 올린 사진은 서버가 아니라 그 브라우저 안에만 저장돼요. 다른 기기와는 공유되지 않아요.
- 폰에서 사이트를 열고 '홈 화면에 추가'를 하면 앱처럼 쓸 수 있어요.
- 내용을 고치려면 data-*.js 파일을 수정해요.
