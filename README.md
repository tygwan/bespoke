# Bespoke

스킬처럼 가볍게 입는 적응형 에이전트 하네스. 사용 가능한 공식 CLI 조합에 맞는 수트를 고르면 지휘자, 구현 역할, 독립 검증 방법이 정해진다. 한 제공사에서는 Markdown만으로 운영하고, 여러 제공사에서는 외부 npm 의존성 없는 Node.js 런타임으로 작업을 배정한다.

## 시작하기

```sh
git clone https://github.com/tygwan/bespoke.git
cd bespoke
```

클론을 열고 아래 한 줄을 에이전트에게 전달한다. 필요한 파일만 옮기는 환경에서는 선택한 수트 본문과 스킬 폴더를 통째로 복사하고 설치 가이드를 함께 전달한다. [환경별 설치와 자가 검증](SETUP.md)

> SETUP.md를 읽고 내 환경의 CLI와 인증 상태를 확인한 뒤, 맞는 수트와 옵션을 골라 기존 지침을 보존하면서 설치해 줘.

## 수트 선택

| 규모 | 공식 CLI | 적용할 처방전 | 독립 검증 |
| --- | --- | --- | --- |
| 1-Piece | agy | [gemini-only](suits/gemini-only.md) | fresh-session |
| 1-Piece | codex | [codex-only](suits/codex-only.md) | fresh-session |
| 1-Piece | claude | [claude-only](suits/claude-only.md) | fresh-session |
| 2-Piece | agy + codex | [gemini-codex](suits/gemini-codex.md) | cross-provider |
| 2-Piece | agy + claude | [gemini-claude](suits/gemini-claude.md) | cross-provider |
| 2-Piece | codex + claude | [codex-claude](suits/codex-claude.md) | cross-provider |
| 3-Piece | agy + codex + claude | [full](suits/full.md) | cross-provider |

1-Piece는 구현 대화를 닫고 원래 요구와 diff 위치를 전달한 새 대화에서 검증한다. 2/3-Piece는 실제 구현자와 다른 제공사를 검증자로 선택한다. 저장소의 AGENTS.md와 보안·권한·승인 계약이 모든 수트보다 우선한다.

## 패키지 구성

| 경로 | 용도 |
| --- | --- |
| [suits/](suits/) | 호스트 지침에 병합할 완성형 Markdown 처방전 일곱 개 |
| [core/constitution.md](core/constitution.md) | 모든 수트에 공통인 운영 원칙 |
| [skills/bespoke-orchestrator/](skills/bespoke-orchestrator/) | 2/3-Piece 필수. 역할 라우팅, 단계별 브리핑, 결과 회수 |
| [skills/handoff/](skills/handoff/) | 선택. 세션 인계서와 재개 프롬프트 작성 |
| [skills/recover-context/](skills/recover-context/) | 선택. 로컬 대화 로그 추출과 컨텍스트 복구 |
| [bin/bespoke.mjs](bin/bespoke.mjs) · [src/](src/) | Node.js 20+ 런타임, 가드레일, 세션 및 로그 관리 |

## 2/3-Piece 런타임 사용 예시

클론에서 `node bin/bespoke.mjs doctor`로 경로·인증·추천 조합을 확인한다. 아래는 `npm link`로 전역 명령을 연결한 뒤 **작업할 저장소**에서 실행하는 예다. 링크 없이 쓸 때는 `bespoke`를 `node "<bespoke-path>/bin/bespoke.mjs"`로 바꾼다.

```sh
bespoke suits
bespoke roles --suit gemini-codex
bespoke run --suit gemini-codex --role astra --phase impl --task parser --prompt "빈 입력 처리를 구현하고 회귀 테스트를 실행해 줘"
bespoke spawn --suit gemini-codex --role neon --phase verify --implemented-by astra --task parser --prompt "diff에서 빈 입력 처리와 오류 경로를 독립 검증해 줘"
```

`run`은 완료를 기다리고 `spawn`은 작업 ID를 반환한다. 다음 예시의 JOB을 반환된 ID로 바꾼다. `inspect`, `wait`, `logs`는 로컬 기록을 사용해 추가 모델 호출 없이 상태와 결과를 확인한다.

```sh
bespoke inspect --id JOB --tail 10
bespoke wait --id JOB
bespoke logs --id JOB
bespoke sessions --cwd .
bespoke ls
```

후속 지시는 완료된 세션에 `bespoke send --id JOB --wait --prompt "누락된 경계 조건을 확인해 줘"`로 보낸다. `bespoke status`로 환경과 현재 수트를 확인한다. 수트를 고정하려면 `BESPOKE_SUIT`를 설정한다. 개별 명령의 `--suit`가 우선한다.

## 개발 검증

클론 루트에서 `npm run check`를 실행한다. Node 내장 테스트가 격리된 홈과 모의 CLI에서 실행 흐름·가드레일을 점검하고, 일곱 수트의 역할·모델·권한을 문서와 대조한다.
