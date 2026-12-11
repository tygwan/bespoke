---
name: recover-context
description: Recover decisions and missing requirements after compaction using a local transcript digest. Use for /rc, recover context or 컨텍스트 복구.
---

# 컨텍스트 복구 / Recover context

이 스킬 디렉터리에서 로컬 추출기를 실행한다. 아래 ID와 아티팩트 경로를 현재 대화에 맞게 바꾼다.

```sh
node scripts/extract-transcript.mjs --conversation-id ID --out /path/to/artifacts/rc-digest.md
```

기본 검색 위치는 현재 사용자 홈의 Gemini brain 폴더다. 다른 저장 위치는 `BESPOKE_BRAIN_DIR`, 직접 선택한 JSONL은 `--transcript FILE`로 지정한다. `--full`은 transcript_full.jsonl을 선택한다. 출력 경로를 생략하면 Markdown을 표준 출력으로 읽을 수 있다.

저장 시 출력되는 JSON에서 digestChars와 recommend_subagent_audit를 확인한다. 12,000자보다 큰 요약은 섹션별로 나누어 읽고, 위임이 허용된 환경에서만 별도 검토자를 사용한다.

- **오염** — 철회된 가정·낡은 브랜치와 경로를 제거한다.
- **상충** — 최신 사용자 결정과 프로젝트 지침·승인 범위를 대조하고 해결이 필요한 충돌을 표시한다.
- **누락** — 압축 전의 미완료 요구, 검사 기준, 실패 교훈을 복구한다.

`git status -sb`, `git worktree list`, `git log -5 --oneline`으로 실제 상태를 대조한다. 런타임을 사용한 작업은 `bespoke sessions --cwd .`도 확인한다. 현재 목표, 세 축의 발견 사항, 검증된 작업 상태와 바로 수행할 다음 단계를 보고한다.
