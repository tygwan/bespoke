---
name: bespoke-orchestrator
description: Route implementation and independent review across active Bespoke CLI roles when coordinating a multi-provider task.
---

# Bespoke 지휘자

작업 저장소에서 `bespoke roles`로 현재 수트의 활성 역할·모델·effort·권한을 확인한다. 전역 명령이 없으면 아래 모든 `bespoke`를 `node "<bespoke-path>/bin/bespoke.mjs"`로 바꾼다. 경로는 스킬 복사본과 별개인 런타임 패키지 루트를 가리킨다. 수트를 한 번만 지정하려면 `--suit`, 같은 셸에서 계속 쓰려면 `BESPOKE_SUIT`를 사용한다.

## 역할 선택

| 역할 | 배정 기준 |
| --- | --- |
| astra | DB·트랜잭션·알고리즘 등 복잡한 핵심 구현, 필요한 경우 설계 검토 |
| sol | 일반·병렬 구현, 타 제공사 구현의 검증과 테스트, 참고 이미지 기반 도식 작업. effort high 이상 |
| neon | 반응형 UI·상호작용 구현, 이미지 검수와 타 제공사 구현 검증. 워커는 medium/high |
| carbon | 한국어 UX·안내·오류 문구와 패치노트의 읽기 전용 일괄 초안 |
| fable | UI/UX 마감·구조 비평을 읽기 전용으로 한 번 수행. 상한 high. claude-only에서는 기본 impl로 쓰기 가능 |
| opus | 인증·권한·원장·마이그레이션 등 고위험 변경의 최종 단일 패스 감사. high 이상 |
| notion | Claude + Notion MCP가 연결된 경우에만 선택. sonnet으로 명시된 Notion 작업만 수행하며 로컬 파일·셸 접근 금지 |

## 배정과 회수

1. 저장소와 하위 디렉터리의 Layer 1 지침, 보안·권한·승인 계약을 읽는다. 작은 수정은 직접 처리한다. 사용자 문샷 지시를 받으면 지휘자가 통합 설계·의존 순서·구체 명령을 준비하고 워커는 할당 범위만 수행한다. 명령서를 작성할 때 [단계별 브리핑 양식](references/role-prompts.md)을 사용한다.
2. 작업 하나당 세션 하나를 사용하고 동시 쓰기는 서로 다른 worktree에 배정한다. 필요한 계약은 `--agents FILE`로 전달한다. 공식 CLI 호출은 지휘자에서 워커 방향으로만 허용한다.
3. 아래는 gemini-codex 수트에서 동일 작업을 구현하고 검증하는 예다. `--prompt-file`은 지휘자가 작성한 브리핑 파일이다. 새 검증에는 `--resume`이나 `--continue-task`를 쓰지 않는다.

```sh
bespoke run --suit gemini-codex --role astra --task parser --phase impl --prompt-file implementation.md
bespoke run --suit gemini-codex --role neon --task parser --phase verify --implemented-by astra --prompt-file verification.md
```

2/3-Piece의 verify/test는 구현자와 다른 제공사에 배정한다. 같은 task에 구현 기록이 있으면 실행기가 구현 제공사를 추론한다. 외부 구현도 실제 구현자를 명시한다. 1-Piece의 fresh-session은 원래 요구·계약·diff 위치만 전달한 별도 대화로 수행한다.

비동기 작업은 `spawn`의 jobId로 `inspect --id ID`, `wait --id ID`, `logs --id ID`를 호출한다. 세 명령은 로컬 기록을 사용한다. 실행 중에는 inspect의 tail에서 이벤트를 보고, 종료 후 결과와 종료 코드를 확인한다. `sessions --cwd .`에서 완료된 세션을 찾고 같은 역할의 후속 작업은 `send --id ID --prompt "후속 지시" --wait`로 이어간다.

## 완료 판정

지휘자가 실제 diff와 호출 경로의 파일·줄, 요구·계약 대비 불변식과 실패 경로, 실행한 정상·경계 테스트의 증거를 확인한다. 화면 변경에는 실입력·브라우저·DOM·스크린샷 중 관찰할 동작에 맞는 방법을 고른다. 참고 이미지가 있으면 `--image FILE`로 전달하고 Claude 화면 검수에는 필요에 따라 `--ui-ux`를 쓴다. 비시각 변경은 N/A로 기록한다. 읽기 전용 Gemini 워커가 수행할 수 없는 셸 테스트는 권한 있는 담당자가 실행한다. 실행한 명령과 PASS / FAIL / NOT_RUN 및 미실행 사유를 구분해 보고한다.
