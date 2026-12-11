# Bespoke 설치와 운영

> 이 저장소의 SETUP.md를 읽고 내 환경의 CLI와 인증 상태를 점검한 뒤, 맞는 수트와 옵션으로 기존 지침을 보존하면서 안전하게 설치해 줘.

준비할 것은 사용할 수트 본문 한 개와 선택한 스킬 폴더다. 1-Piece는 수트 Markdown만으로 시작한다. 2/3-Piece는 Node.js 실행기와 지휘자 스킬도 준비한다. 전체 클론을 사용할 수 없는 환경에서는 이 가이드와 선택한 처방전을 함께 복사하고, 런타임을 쓸 때는 `bin/`, `src/`, `package.json`을 같은 패키지 루트에 유지한다.

## Step 1 · 환경 진단

지휘자를 실행할 셸에서 점검한다. macOS·Linux·WSL에서는 아래 명령을 사용한다. PowerShell에서는 `Get-Command agy,codex,claude -ErrorAction SilentlyContinue`로 경로를 확인한다.

```sh
command -v agy
command -v codex
command -v claude
```

Node를 쓸 경우 클론 루트에서 다음을 실행한다. 런타임은 Node.js 20 이상이 필요하다. **1-Piece Markdown 단독 운영에는 Node가 필요 없다.**

```sh
node --version
node bin/bespoke.mjs doctor
```

`availableProviders`는 경로가 발견된 CLI 목록이고 `recommendedSuit`는 그 조합의 추천값이다. `currentSuit`가 실제 선택값이다. 추천을 적용하려면 Step 4에서 수트를 지정한다. `auth`에서 사용할 제공사가 각각 `authenticated`인지 확인한다. 수동 점검 시 지휘자 또는 사용자가 설치된 CLI에 한해 `agy usage`, `codex login status`, `claude auth status`를 실행한다. `unknown`이면 해당 호스트에서 상태를 직접 확인하고 `unauthenticated`이면 공식 로그인 후 재점검한다. 워커 안에서 호스트 CLI를 재호출하지 않는다. 사용 가능한 제공사가 없으면 이 단계에서 멈춘다.

## Step 2 · 인증된 CLI 조합으로 처방전 선택

| CLI 조합 | 규모 | 병합할 본문 | 지휘자 | 독립 검증 |
| --- | --- | --- | --- | --- |
| agy | 1-Piece | [gemini-only](suits/gemini-only.md) | Gemini 4 Neon (xhigh) | fresh-session |
| codex | 1-Piece | [codex-only](suits/codex-only.md) | Codex Moderator | fresh-session |
| claude | 1-Piece | [claude-only](suits/claude-only.md) | Claude Moderator | fresh-session |
| agy + codex | 2-Piece | [gemini-codex](suits/gemini-codex.md) | Gemini 4 Neon (xhigh) | cross-provider |
| agy + claude | 2-Piece | [gemini-claude](suits/gemini-claude.md) | Gemini 4 Neon (xhigh) | cross-provider |
| codex + claude | 2-Piece | [codex-claude](suits/codex-claude.md) | Claude / Codex Moderator | cross-provider |
| agy + codex + claude | 3-Piece | [full](suits/full.md) | Gemini 4 Neon (xhigh) | cross-provider |

여기서 Gemini 런타임 제공사는 공식 Antigravity CLI인 `agy`다. 1-Piece에서는 새 대화에 원래 요구사항과 diff 위치만 전달한다. 2/3-Piece에서는 구현자를 기록하고 다른 제공사에 검증을 맡긴다. 처방전의 역할 표에서 기본 phase와 권한을 확인한다.

## Step 3 · 지휘자 호스트에 지침과 스킬 배치

| 호스트 | 전역 지침 | 프로젝트 범위 | 사용자 스킬 폴더 |
| --- | --- | --- | --- |
| Antigravity / Gemini | `~/.gemini/GEMINI.md` (Windows `%USERPROFILE%\.gemini\GEMINI.md`) | 이 가이드는 전역 적용을 사용 | `~/.gemini/config/skills/` (Antigravity) |
| Claude Code | `~/.claude/CLAUDE.md` | `.claude/CLAUDE.md` | `~/.claude/skills/` |
| OpenAI Codex | `~/.codex/AGENTS.md` | 저장소 루트 `AGENTS.md` | `~/.codex/skills/`를 읽는 호스트에서 사용. 표준 사용자 탐색 경로는 `~/.agents/skills/` |

Antigravity는 앱과 CLI가 공유하는 전역 스킬 폴더를 사용한다. 별도 Gemini CLI에서 Markdown 스킬을 사용할 때는 그 호스트의 `~/.gemini/skills/`를 확인한다. Codex는 현재 호스트가 탐색하는 경로 하나만 선택한다. [Antigravity 탐색 규칙](https://antigravity.google/docs/customization-discovery/) · [Gemini CLI 스킬](https://geminicli.com/docs/cli/tutorials/skills-getting-started/) · [Claude 지침](https://code.claude.com/docs/en/memory) · [Claude 스킬](https://code.claude.com/docs/en/skills) · [Codex 스킬](https://learn.chatgpt.com/docs/build-skills)

1. 실제 실행 계정과 지침의 적용 범위를 고른다. **기존 저장소의 AGENTS.md와 보안·권한·승인 계약(Layer 1)은 수정하지 않는다.** 프로젝트 경로가 이미 계약을 담고 있으면 전역 지침을 사용한다.
2. 기존 사용자 지침은 먼저 별도 이름으로 백업한다. 파일을 열어 선택한 처방전 본문을 독립된 제목 아래 한 번만 추가한다. 수트를 바꿀 때는 이전에 추가한 본문만 교체한다. 지침 파일 전체를 덮어쓰지 않는다. 백업과 diff를 대조해 사용자 문구가 보존되었는지 확인한다.
3. 선택한 스킬마다 원본 디렉터리 전체를 호스트의 스킬 폴더 아래 같은 이름으로 복사하거나 절대 경로 심볼릭 링크를 만든다. 예를 들어 Claude 지휘자의 최종 파일은 `~/.claude/skills/bespoke-orchestrator/SKILL.md`와 그 옆 `references/role-prompts.md`다. 대상 이름이 이미 있으면 원본과 대조하고 사용자 스킬을 보존한다. 링크 권한이 제한된 PC에서는 복사한다.
4. Windows와 WSL을 병행하면 두 쪽의 홈과 링크의 실제 대상부터 확인한다. 같은 GEMINI.md를 가리키면 한 번만 병합한다. 서로 다른 파일이면 각 원본을 백업하고 같은 수트 섹션만 동기화한다. 호스트의 새 대화에서 지침과 스킬이 발견되는지 확인한다.

## Step 4 · 선택 옵션 체크리스트

- [ ] **수트 고정.** 단일 명령의 `--suit` > 셸의 `BESPOKE_SUIT` > `~/.bespoke/config.json`의 `suit` > 기본 `full` 순이다. 예를 들어 POSIX 셸에서는 `BESPOKE_SUIT=gemini-codex node bin/bespoke.mjs roles`, PowerShell에서는 `$env:BESPOKE_SUIT = 'gemini-codex'` 후 `node bin/bespoke.mjs roles`를 실행한다. Markdown 본문과 런타임 수트는 같은 이름으로 맞춘다. 완료된 작업에 이어 쓰는 `send`는 `--suit`와 `BESPOKE_SUIT`가 없으면 그 작업에 기록된 수트를 이어받는다.
- [ ] **Notion.** Claude를 포함한 수트에서 Claude + Notion MCP를 실제 사용할 때만 선택한다. 기본 `includeNotion`은 true이며 연결을 자동 판별하지 않는다. 끄려면 `roles`·`run`·`spawn`·`send`에 `--no-notion`, 환경에 `BESPOKE_NO_NOTION=1`, 또는 설정에 `"includeNotion": false`를 사용한다. 활성 역할 `notion`은 모델 `sonnet`과 Notion 전용 도구만 쓴다. Markdown 단독에서는 해당 역할을 배정할지 지휘자가 결정한다.
- [ ] **번들 스킬.** `skills/bespoke-orchestrator`는 2/3-Piece 지휘자에게 필수다. `skills/handoff`는 선택 사항으로 `/handoff` 세션 인계서를 작성한다. `skills/recover-context`도 선택 사항이며 `/rc` 요청으로 로컬 로그를 모델 호출 없이 추출·감사한다. 호스트가 별칭을 제공하지 않으면 스킬 이름으로 요청한다. 로그 추출 스크립트에는 Node가 필요하다.
- [ ] **OS·상태 격리.** macOS·Linux·WSL 안에서 Node와 CLI를 같이 쓰면 `native`로 실행한다. Windows PowerShell에서 설정 파일 없이 WSL 브리지를 켜려면 `BESPOKE_EXECUTION_MODE=wsl`을 지정한다(PowerShell 문법은 `$env:BESPOKE_EXECUTION_MODE = 'wsl'`). `wsl.exe -l -q`로 확인한 배포판 이름을 `$env:BESPOKE_WSL_DISTRO`에 지정한다. 두 환경 변수는 각각 설정 파일의 `executionMode`, `wslDistro`보다 우선한다. 허용 모드는 `auto`, `native`, `wsl`이다. Windows에서 기본값 `auto`일 때 doctor는 양쪽을 탐지하므로 WSL 실행은 `wsl`로 명시한다. 프로젝트나 셸별 상태는 `BESPOKE_HOME`으로 분리한다. 설정은 그 아래 `config.json`, 세션·작업·로그는 `state/`에 저장된다. 공급자 인증은 각 실행 환경에서 관리한다.
- [ ] **모델·effort.** 배정 전 `roles`의 활성 모델과 `allowedEfforts`를 확인한다. `sol`·`opus`의 하한은 high, `fable`의 상한은 high다. 범위 밖 effort는 역할 대역으로 보정한다. Haiku 모델명은 런타임이 거부한다. 다른 저추론 모델도 대체 모델로 지정하지 않는다. 모델 ID를 바꿀 때는 해당 공식 CLI에서 쓸 수 있는 이름을 선택한다.
- [ ] **전역 명령.** 필요하면 패키지 루트에서 `npm link`를 실행해 `bespoke`를 연결한다. 전역 쓰기가 제한된 PC에서는 링크 없이 `node "<bespoke-path>/bin/bespoke.mjs" …`를 사용한다. 실제 작업 저장소를 현재 디렉터리로 두고 런타임만 절대 경로로 호출할 수 있다.

선택 설정 예시다. 필요한 키만 기존 JSON 객체에 병합한다. 파일이 없으면 기본값을 사용한다. 파일을 읽을 수 없거나 올바른 JSON 객체가 아니면 CLI가 해당 경로를 표시하고 종료 코드 2로 중단한다.

```json
{
  "suit": "codex-claude",
  "includeNotion": false,
  "executionMode": "native",
  "wslDistro": null,
  "modelOverrides": {
    "sol": { "model": "gpt-6.2-sol", "thinking": "high" }
  }
}
```

## Step 5 · 설치 후 자가 검증

**1-Piece** — 새 호스트 대화에서 선택한 수트·활성 역할·Layer 1 우선순위를 설명하게 한다. 백업과 지침의 diff를 확인하고, 복사한 선택 스킬의 SKILL.md와 참조 파일을 열어 본다. 구현 대화와 다른 새 대화에서 처방전의 검증 예시를 한 번 수행하고 두 세션을 구분해 기록한다.

**2/3-Piece** — 선택한 행의 값을 아래 POSIX 셸 예시에 대입한다. PowerShell에서는 변수 자리마다 해당 행의 값을 직접 넣고 종료 코드는 `$LASTEXITCODE`로 확인한다.

| suit | impl | reviewer |
| --- | --- | --- |
| gemini-codex | neon | sol |
| gemini-claude | neon | fable |
| codex-claude | astra | opus |
| full | astra | neon |

```sh
suit=gemini-codex
impl=neon
reviewer=sol
node bin/bespoke.mjs doctor
node bin/bespoke.mjs roles --suit "$suit"
node bin/bespoke.mjs run --suit "$suit" --role "$reviewer" --phase verify --implemented-by "$impl" --dry-run
node bin/bespoke.mjs run --suit "$suit" --role "$impl" --phase verify --implemented-by "$impl" --dry-run
echo "$?"
```

doctor에서 인증과 실행 환경을, roles에서 처방전 및 Notion 선택과의 일치를 확인한다. 첫 dry-run은 종료 코드 0, JSON의 `status: "planned"`와 `readOnly: true`가 기대값이다. Windows→WSL 사용자는 이 JSON에서 `executionMode: "wsl"`이고 `wslDistro`가 사용할 배포판 이름으로 채워졌는지 확인한다. 마지막 dry-run은 같은 제공사 검증이므로 `BLOCKED`와 종료 코드 **2**가 기대값이다. 두 계획 검사 모두 모델 호출이나 세션 생성을 하지 않는다.

## Step 6 · 수동 제거

1. 백업과 대조해 사용자 지침에 추가했던 수트 섹션만 제거한다.
2. 배치 기록을 보고 직접 복사한 스킬 폴더 또는 만든 링크만 제거한다. 복사 후 직접 편집한 파일은 먼저 보관한다.
3. Bespoke용으로 만든 `~/.bespoke/config.json`(경로를 지정했다면 `$BESPOKE_HOME/config.json`)을 제거한다. 세션·작업·로그까지 영구 삭제할 때만 `~/.bespoke/state/` 또는 해당 `$BESPOKE_HOME/state/`를 삭제한다. 전역 링크를 만들었다면 `npm unlink -g bespoke`로 해제하고 마지막으로 자신이 설정한 환경 변수를 해제한다.
