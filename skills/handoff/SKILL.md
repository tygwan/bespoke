---
name: handoff
description: Write a compact phase-transition handoff and a starter prompt when the user asks for /handoff, 인계서 or 세션 넘기기.
---

# 세션 인계 / Handoff

1. 현재 저장소에서 `git status -sb`, `git worktree list`, `git log -5 --oneline`을 확인한다. 런타임을 사용한 작업은 `bespoke sessions --cwd .`도 확인한다.
2. 대화 로그, Node.js 및 recover-context가 있으면 형제 스킬 recover-context의 `scripts/extract-transcript.mjs`를 실행한다. 아래 명령은 이 SKILL.md가 있는 디렉터리 기준이다. 출력 파일은 작업의 아티팩트 폴더에 둔다.

   ```sh
   node ../recover-context/scripts/extract-transcript.mjs --conversation-id ID --out /path/to/artifacts/digest.md
   ```

3. 아티팩트 폴더에 `handoff-<slug>.md`를 **80줄 이내**로 작성한다. 목표·비목표, 확정된 사용자 결정과 권한, 검증된 파일 및 커밋, 재개 가능한 task/role/sessionId, 주의할 제약, 다음 행동 1~3개를 담는다. 실행한 검사와 미실행 검사를 구분한다.
4. 새 세션에 붙여 넣을 3~5줄 프롬프트를 함께 전달한다.

```text
<인계서 경로>를 읽고 현재 저장소의 AGENTS.md를 확인해줘.
git status와 인계서에 적힌 세션을 대조해줘.
승인된 범위 안에서 첫 번째 미완료 단계부터 진행해줘.
```
