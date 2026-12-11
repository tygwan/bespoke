# bespoke

정장처럼 갈아입는 적응형 에이전트 하네스. 설치된 Gemini, Codex, Claude CLI의 조합을 감지해 구현과 독립 검증을 맡을 역할을 구성한다. **A zero-dependency CLI that fits implementation and independent review roles to the model providers on your machine.**

| 수트 / Suit | 제공사 / Providers | 독립 검증 / Independent review |
| --- | --- | --- |
| 1-Piece · `gemini-only` | Gemini (`agy`) | 신규 세션 / Fresh session |
| 1-Piece · `codex-only` | Codex | Fresh session |
| 1-Piece · `claude-only` | Claude | Fresh session |
| 2-Piece · `gemini-codex` | Gemini + Codex | 다른 제공사 / Cross-provider |
| 2-Piece · `gemini-claude` | Gemini + Claude | Cross-provider |
| 2-Piece · `codex-claude` | Codex + Claude | Cross-provider |
| 3-Piece · `full` | Gemini + Codex + Claude | Cross-provider |

## 설치 / Install

Node.js 20 이상과 사용할 제공사의 인증된 공식 CLI가 필요하다. Use a linked checkout, or run directly with npx.

```sh
git clone https://github.com/tygwan/bespoke.git
cd bespoke
npm link
bespoke doctor
```

```sh
npx --package=github:tygwan/bespoke bespoke suits
```

## 빠른 시작 / Quick start

```sh
bespoke fit --dry-run
bespoke fit
bespoke use codex-only
bespoke roles
bespoke run --role astra --task parser --prompt "파서의 빈 입력 처리를 구현하고 테스트해줘"
bespoke run --role sol --phase verify --task parser --prompt "diff와 실패 경로를 독립 검증해줘"
```

`fit`은 CLI 조합에 맞춰 추천하고 `use`는 지정한 수트를 설치한다. 검증은 같은 task의 직전 구현자를 추론한다. 외부 구현에는 `--implemented-by`를 지정한다. A solo review starts in a fresh session. Multi-provider suits require a different provider when the implementer is known.

- **비동기 실행 / Background jobs** — `bespoke spawn --role astra --task parser --prompt-file brief.md`가 반환한 ID로 `bespoke wait --id ID`, `bespoke logs --id ID`, `bespoke inspect --session ID`를 실행한다.
- **이어가기 / Resume** — `bespoke sessions --cwd .`로 세션을 확인하고 `bespoke send --id parser --prompt "경계값 테스트도 실행해줘" --wait`로 이어간다. `run --continue-task parser`는 역할과 프롬프트를 함께 지정한다. Claude 세션 분기는 `--resume ID --fork`를 쓴다.
- **실행 기록 / State** — 설정은 `~/.bespoke/config.json`, 작업 결과와 제공사 로그는 `~/.bespoke/state/`에 저장한다. Override the package home with `BESPOKE_HOME`. `--max-output-chars` limits the displayed result. Full output is available via `logs`.
- **환경 / Platforms** — macOS·Linux·WSL 내부는 네이티브로 실행한다. Windows에서 WSL 모드가 선택되면 감지한 배포판을 사용한다. `BESPOKE_WSL_DISTRO`로 배포판을 선택할 수 있다.

## 설치 범위와 제거 / Install and remove

`--targets gemini,claude,codex`로 적용할 호스트를 선택한다. 설치기는 각 호스트의 지침 파일에 `<!-- bespoke:start ... -->`와 `<!-- bespoke:end -->` 사이의 블록을 관리한다. 첫 설치 시 기존 지침은 패키지 홈의 `backups/`에 백업한다. `fit --replace`는 마커가 없는 기존 지침 전체를 백업 후 교체한다.

```sh
bespoke fit --suit full --mirror-home ./demo-home --no-notion --dry-run
bespoke uninstall --targets claude,codex --dry-run
bespoke uninstall --targets claude,codex
```

`--mirror-home DIR` installs into DIR as the target user home. A saved mirror is reused on subsequent commands. Uninstall removes managed instruction blocks and bundled skill files that still match their installed contents. User notes, unmanaged skills, backups and session records are preserved. `bespoke --help` lists all commands.

## 구조 / Project layout

| 경로 | 용도 / Purpose |
| --- | --- |
| `bin/bespoke.mjs` | CLI 진입점 / entry point |
| `src/` | 수트·가드레일·설치기·CLI 실행 및 세션 관리 |
| `core/` | 공통 원칙과 설치용 역할·지휘자 템플릿 |
| `skills/` | 포터블 인계 및 대화 복구 스킬 |
| `test/` | 격리된 홈과 가짜 CLI를 사용하는 Node 내장 테스트 |

`npm run check` runs syntax checks and the offline test suite.
