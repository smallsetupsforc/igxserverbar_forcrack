# 크랙 IGX 점수 바 Lite

크랙·케이브덕·티팟·플레이툰·로판에서 IGX 모델 점수를 보여주는 Tampermonkey userscript입니다. 높이 26px의 한 줄 바, 가로 스크롤, 사이트별 모델 선택 저장, 5분 점수 갱신을 제공합니다. 실행에 필요한 외부 라이브러리는 없습니다.

**[설치 / 최신 버전](https://raw.githubusercontent.com/smallsetupsforc/igxserverbar_forcrack/main/crack-igx-lite.user.js)** · [변경 기록](CHANGELOG.md) · [IGX](https://rs.igx.kr/)

## 설치와 업데이트

1. Tampermonkey가 동작하는 브라우저에서 위 설치 링크를 엽니다.
2. 설치 또는 업데이트를 확인하고 아래 지원 사이트의 채팅방을 새로고침합니다.
3. 각 사이트에서 바 오른쪽 **⚙ → 원하는 모델 선택 → 저장**. 선택은 사이트별로 저장됩니다. 크랙은 이전 선택을 이어 쓰고, 새로 추가된 사이트는 각각 기본 목록에서 시작합니다.

버전 1.1.0부터 이 저장소의 `main`에 있는 메타데이터로 업데이트를 확인하고, 같은 저장소의 userscript를 내려받습니다. Tampermonkey에서 스크립트 자동 업데이트가 켜져 있어야 하며 확인 주기는 Tampermonkey 설정을 따릅니다. 수동으로는 Tampermonkey 대시보드의 업데이트 확인 기능을 사용할 수 있습니다.

**이전 대화에서 받은 1.0.x 파일은 한 번 위 링크로 업데이트해야 GitHub 업데이트 주소가 등록됩니다.** 이름·namespace·선택 저장 키를 유지했으므로 기존 항목을 업데이트하면 모델 선택이 유지됩니다. 중복 설치 대신 기존 스크립트의 업데이트를 선택하세요. 설치 화면이 뜨지 않으면 기존 스크립트 편집기에서 파일 전체를 교체하고 저장해도 됩니다.

## 모델 목록 / 2026-12-02 확인

공식 [`/api/v2/models`](https://rs.igx.kr/api/v2/models)에서 **27개**를 확인하고 모든 모델을 실제 점수 묶음 API로 조회했습니다. 이번에 추가한 모델은 **`gemini-4-hydrogen`**입니다.

| 제공사 | 선택 가능한 모델 ID |
|---|---|
| Anthropic / 10개 | `claude-fable-5.1`, `claude-fable-5`, `claude-opus-5.5`, `claude-opus-5`, `claude-opus-4.8`, `claude-opus-4.7`, `claude-opus-4.6`, `claude-sonnet-5.5`, `claude-sonnet-5`, `claude-haiku-5.5` |
| Google / 9개 | `gemini-4-hydrogen`, `gemini-4-argon`, `gemini-3.1-pro-preview`, `gemini-2.5-pro`, `gemini-3.8-flash`, `gemini-3.7-flash`, `gemini-3.6-flash`, `gemini-3.5-flash`, `gemini-3.5-flash-lite` |
| OpenAI / 6개 | `gpt-6-sol`, `gpt-6-luna`, `gpt-6.1-terra`, `gpt-5.6-sol`, `gpt-5.6-terra`, `gpt-5.6-luna` |
| DeepSeek / 2개 | `deepseek-v4.1-flash`, `deepseek-v4-pro` |

설정을 열 때 목록을 조회하고 5분 동안 재사용합니다. 5분이 지난 뒤 다시 열면 최신 목록을 가져오므로 API에 모델이 추가될 때마다 스크립트를 새로 설치할 필요가 없습니다. 새 모델을 자동으로 체크하지는 않습니다. **기존 사용자는 ⚙에서 Hydrogen 등 필요한 모델을 추가 선택하세요.**

목록 조회에 실패하면 이전 목록 또는 위 날짜에 확인한 27개 목록을 사용하고 그 사실을 표시합니다. 점수는 대체값을 만들지 않고 항상 실제 API 응답만 표시합니다. IGX 목록에서 사라진 선택 항목은 별도 표시해 해제할 수 있습니다.

새 설치의 기본 선택은 Fable 5.1·5, Opus 5.5·5, Sonnet 5.5·5, Gemini 4 Hydrogen·4 Argon·3.1 Pro Preview·2.5 Pro입니다. 크랙 대화모드 이름과의 대응을 추정하지 않습니다.

## 가벼움과 요청 방식

- 5분마다 선택한 모델만 `GET /api/v2/simple/bulk?models=…`로 조회합니다. 공식 클라이언트의 최대 20개 제한을 따라, 27개를 모두 선택하면 20+7의 두 요청으로 나눕니다.
- 모델 선택 변경 후에도 점수 갱신 간 최소 1분을 둡니다. 탭이 숨겨지거나 채팅방을 벗어나면 타이머와 진행 중 요청을 중단합니다.
- 모델 목록은 설정을 열 때만 조회합니다. 목록 전용 백그라운드 폴링은 없습니다.
- 바와 설정 UI는 Shadow DOM에 둡니다. 채팅 레이아웃이 통째로 교체되면 바를 다시 삽입합니다. 메시지 영역은 감시하지 않습니다.
- 점수는 메모리에 보관하며 Tampermonkey에는 사이트별로 선택한 모델 ID만 저장합니다. 같은 사이트의 다른 탭에서는 새로고침하면 최신 선택이 반영됩니다.

브라우저 직접 조회(`credentials: 'omit'`, `referrerPolicy: 'no-referrer'`)를 먼저 사용합니다. 네트워크 실패 때만 Tampermonkey의 익명 요청으로 한 번 대체합니다. HTTP/API 오류에는 다른 경로로 중복 요청하지 않습니다. 각 경로의 제한 시간은 12초입니다. HTTP 429와 읽을 수 있는 `Retry-After`는 대기 시간에 반영합니다.

공식 주소는 `https://rs.igx.kr/api/v2`입니다. 실제 HTTP 307 이동 목적지인 `https://igx-radiosonde-api-striker.b-cdn.net/v2`도 확인했으며, 두 호스트만 `@connect`와 최종 응답 주소 검사에 허용했습니다. 공개 API는 인증 없이 응답하고 두 구간에 CORS `*`가 설정되어 있습니다.

공식 [OpenAPI](https://rs.igx.kr/openapi.json)와 [JS 클라이언트](https://github.com/team-igx/radiosonde-js/blob/master/src/radiosonde-api.ts)를 참고합니다. 실제 bulk의 `measuredAt`은 밀리초 숫자였고 `status`는 문자열이었습니다. 일부 문서와 타입 선언이 일치하지 않아 상태 코드를 추정하지 않고 점수·측정 시각만 검증합니다.

## 공개 전 보안 점검

- 배포 파일에 개인 API 키, GitHub 토큰, 로그인 쿠키, 개인 파일 경로를 포함하지 않았습니다. 개인 모델 API를 호출하지 않고 IGX의 공개 통계 API만 조회합니다.
- 채팅 내용, 입력 내용, 계정 저장소, 로그인 토큰을 읽는 코드가 없습니다. 외부 요청의 쿼리는 선택한 공개 모델 ID뿐입니다. 모델명과 응답 메시지는 HTML로 실행하지 않습니다.
- 외부 JS·CSS·폰트·이미지, `eval`, 동적 코드 로딩, 분석·광고 수집 기능이 없습니다. GitHub 업데이트 확인은 Tampermonkey가 위 배포 주소를 사용합니다.
- 연결 권한에 `*`를 사용하지 않습니다. 새 버전 배포는 이 저장소의 `main`에 반영된 코드를 따릅니다.

이 점검은 공개 파일의 코드와 요청 동작을 확인한 것이며, 제3자 API나 Tampermonkey 자체에 대한 보안 보증을 뜻하지 않습니다.

## 화면 적용과 표시

| 사이트 | 바가 표시되는 채팅 주소 |
|---|---|
| 크랙 | `/characters/{id}/chats[/{chatId}]`, `/stories/{id}/episodes[/{chatId}]` |
| 케이브덕 | `/ko/talk/{chatId}` 등 언어별 대화 경로 |
| 티팟 | `/chat/{chatId}`, `/chat/new/{characterId}` |
| 플레이툰 | `/ko/rooms/{roomId}` 등 언어별 대화 경로. `www` 주소와 모델 선택을 공유합니다. |
| 로판 | `/chat/{chatId}` |

다섯 사이트의 채팅 레이아웃 맨 위에 바가 별도 줄로 들어갑니다. 헤더와 메시지 영역은 그 아래에 배치됩니다. ⚙ 설정을 펼치면 같은 자리에서 아래로 늘어납니다. 로딩이 끝난 뒤에도 채팅 레이아웃에 삽입할 자리를 찾지 못하면 바를 표시하지 않습니다.

점수는 반올림합니다. `—`는 데이터 없음 또는 갱신 대기, `*`는 오류 후 남은 값 또는 15분 이상 지난 측정값입니다. 오류 이유는 상태 문구의 툴팁과 설정 안내에서 확인할 수 있습니다. 전부 해제하면 점수 요청을 멈춥니다.

점수는 IGX가 외부에서 측정한 모델별 참고 지표입니다. [IGX FAQ](https://rs.igx.kr/faq)

## 개발·검증·배포

실행용 스크립트에는 의존성이 없습니다. Playwright는 개발용 테스트에만 사용합니다.

```sh
npm ci
npx playwright install chromium
npm run build:meta
npm test
```

설치된 Chrome을 쓰려면 `CHROME_PATH`에 해당 실행 파일 경로를 지정합니다. 테스트는 API를 모의한 브라우저 화면에서 모델 목록 갱신·선택 유지·27개 분할 조회·모바일 폭·탭 전환·익명 통신·CDN 검사·오류 처리를 검증합니다. 실제 API 목록과 27개 점수 응답도 별도로 확인했습니다. 실제 Tampermonkey 설치 환경과 모바일 OS의 검증 범위는 별도입니다.

배포 시 `crack-igx-lite.user.js`의 `@version`, `package.json` 버전 및 변경 기록을 갱신하고 `npm run build:meta`로 메타데이터를 생성한 뒤 테스트합니다. 두 배포 파일을 같은 커밋으로 `main`에 올리면 Tampermonkey가 새 버전을 확인할 수 있습니다. `.meta.js`를 따로 편집하지 마세요.
