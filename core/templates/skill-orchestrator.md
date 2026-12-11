---
name: bespoke-orchestrator
description: Use the installed Bespoke suit to assign implementation, copy, verification and test work to active CLI roles.
---

# {{SUIT_LABEL}}

수트 `{{SUIT_NAME}}` ({{SUIT_PIECE}}) · 지휘자 {{MODERATOR}} · 독립검증 `{{INDEPENDENCE_MODE}}`

{{ROLE_TABLE}}

## 작업 배정

사용자 지시 → 지휘자가 목표·비목표·계약·완료 조건을 명시한 워커 명령 준비 → 워커가 할당 범위 안에서 수행. 병렬 수정은 별도 worktree에 배정한다. 워커에서 재위임하지 않는다.

활성 역할은 {{ROLE_LIST}}이다. 아래의 ROLE과 REVIEWER를 위 표에서 선택한다. 작업 폴더에서 실행한다.

```sh
bespoke run --suit {{SUIT_NAME}} --role ROLE --phase impl --task parser --prompt-file implementation.md
bespoke run --suit {{SUIT_NAME}} --role REVIEWER --phase verify --task parser --prompt-file verification.md
```

같은 task의 구현 기록에서 제공사를 추론한다. 외부에서 구현했다면 `--implemented-by`로 지정한다. 2/3-Piece는 다른 제공사, 1-Piece는 새 세션을 배정한다. 비동기 실행은 `bespoke spawn`, 진행 확인은 `bespoke inspect --id JOB`, 완료 대기는 `bespoke wait --id JOB`을 사용한다.

## 완료 증거

1. 실제 diff와 호출 경로를 열어 `file:line` 근거를 남긴다.
2. 계획과 계약의 불변식, 실패 경로, 경계값을 대조한다.
3. UI는 변경에 맞게 브라우저 입력, DOM, 스크린샷 또는 렌더 결과로 확인한다. 비시각 변경은 N/A로 표시한다.
4. 정상·실패 테스트를 실행하고 명령과 PASS / FAIL / NOT_RUN을 기록한다.

단계별 명령서 양식은 `references/role-prompts.md`에 있다.
