# Bespoke · full

수트 `3-piece` · 지휘자 **Gemini 4 Neon (xhigh)** · 독립검증 `cross-provider`

지휘자는 bespoke-orchestrator 스킬로 아래 역할을 배정한다. 역할을 호출할 때 이 수트를 명시하거나 BESPOKE_SUIT로 고정한다.

## 운영 원칙

1. 저장소 루트와 하위의 AGENTS.md·CLAUDE.md 및 보안·권한·승인 계약(Layer 1)을 먼저 읽고 각 명령서에 전달한다. 충돌하면 멈추고 해당 조항을 보고한다.
2. 지휘자는 실제 diff·호출 경로, 계획과 계약의 불변식·반례, 변경에 맞는 화면 증거, 정상·실패 테스트를 직접 확인한다. 화면은 실입력·브라우저·DOM·스크린샷 중 알맞은 방식을 택하고 비시각 변경은 N/A로 기록한다. 명령별 PASS / FAIL / NOT_RUN과 미실행 이유를 남긴다.
3. 검증·테스트는 구현 제공사와 다른 제공사에 배정한다. 지휘자는 위험도에 따라 검증 깊이를 조절하고 일반 검사에 고추론 모델을 과잉 배정하지 않는다. Haiku 등 저추론 모델은 배제한다.
4. 사용자 의도와 최소 동작 단위를 먼저 확정한다. 1~2파일의 작은 수정은 지휘자가 직접 처리한다. 작업 단위별 세션을 유지하고 동시 쓰기는 별도 git worktree로 격리한다. 공식 호스트만 사용하며 워커가 지휘자나 다른 워커를 호출하지 않는다.

## 활성 역할과 기본 권한

| 역할 | 모델 | 기본 effort | 허용 effort | 기본 phase | 로컬 권한 | 강점 |
| --- | --- | --- | --- | --- | --- | --- |
| `astra` | `gpt-6.2-astra` | high | medium, high, xhigh | impl | 쓰기 가능 | 백엔드·DB·트랜잭션·알고리즘·성능 구현, 설계 자문 |
| `sol` | `gpt-6.2-sol` | high | high, xhigh | impl | 쓰기 가능 | 병렬 구현, 독립 검증·테스트, 한글·도식 이미지 보조 |
| `neon` | `gemini-4-neon` | medium | medium, high | impl | 쓰기 가능 | UI/UX·반응형 구현, 시각 검수, 독립 검증·테스트 |
| `carbon` | `gemini-4-carbon` | medium | medium, high | copy | 읽기 전용 | 현장 한국어 UX 문구·오류 안내·패치노트 일괄 초안 |
| `fable` | `claude-fable-5-2` | medium | low, medium, high | verify | 읽기 전용 | UI/UX 마감 및 아키텍처 비평, 단일 패스 |
| `opus` | `claude-opus-5-5` | high | high, xhigh, max | verify | 읽기 전용 | 인증·결제·원장·마이그레이션 등 고위험 경계 최종 단일 감사 |
| `notion` | `sonnet` | low | low, medium | notion | 로컬 접근 금지 | 연결된 Notion MCP의 날짜·필터·다건 DB 작업만 수행 |

검증(verify)은 항상 읽기 전용이다. 테스트(test)의 기본 쓰기 권한은 역할 표를 따른다.
지휘자 xhigh는 호스트 설정이다. 워커는 표의 대역을 따르며 런타임은 Gemini 모델명에 effort 접미사를 붙여 공식 `agy -p`로 호출한다. 읽기 전용 Gemini 워커는 셸을 실행하지 않는다. 필요한 테스트는 실행 가능한 담당자가 수행하고 결과를 첨부한다.
fable과 opus는 기본 strict MCP로 실행한다. Claude의 읽기 전용 실행은 plan 모드다. notion은 선택 모듈이며 Claude에 Notion MCP가 연결된 경우에만 사용한다. dontAsk 모드에서 `mcp__claude_ai_Notion__*` 도구만 쓰며, 명시적으로 허용된 외부 변경만 수행한다.

## 문샷 흐름

사용자 문샷 지시 → 지휘자가 통합 설계·실행 순서·대상 파일·비목표·완료 검사를 담은 워커 명령 준비 → 워커가 할당 범위에서 수행 → 독립 검증 결과를 지휘자가 확인한다.

일반 구현은 sol, 복잡한 저장 로직은 astra에 맡긴다. 화면은 neon, 문구는 carbon이 담당한다. fable은 마감 비평, opus는 권한·원장 등 고위험 경계의 최종 감사에 한 번씩 쓴다.

## 교차 검증과 사용 예시

작업 저장소에서 아래 두 명령을 순서대로 실행한다. 지휘자는 구현이 끝나면 동일 task에서 새 검증을 시작한다. 외부 구현에도 실제 구현자를 `--implemented-by`로 전달한다. 동일 제공사의 verify/test는 종료 코드 2로 차단된다.

```sh
bespoke run --suit full --role astra --task example --phase impl --prompt "재시도 시 중복 저장을 막고 회귀 테스트를 추가한다."
bespoke run --suit full --role neon --task example --phase verify --implemented-by astra --prompt "중복 저장 계약과 실패 경로를 점검한다. UI 변경은 없다."
```
