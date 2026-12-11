# 워커 명령서 / Worker brief

`bespoke roles`로 현재 수트에서 담당자를 선택한다. 지휘자는 사용자 지시를 아래 항목이 채워진 명령서로 바꾸고 워커는 그 범위를 수행한다.

| 단계 | 명령서에 포함할 내용 |
| --- | --- |
| impl | 사용자 목표, 담당 파일과 호출 경로, 허용된 수정, 비목표, 재현 가능한 완료 검사 |
| verify | 실제 diff·소스 위치, 설계 계약 및 반례, 변경에 적합한 시각 확인 또는 N/A, 실행한 테스트와 판정 |
| test | 정상·실패·경계 사례, 실행 환경, 기대값과 관찰값, 미실행 사유 |
| copy | 독자, 사용 상황, 원문과 길이 제한, 제출할 문구 |
| notion | 대상 페이지/DB, 허용된 작업, 반환할 페이지 ID와 확인 항목 |

```sh
bespoke run --role ROLE --task TASK --phase impl --prompt-file brief.md
bespoke run --role REVIEWER --task TASK --phase verify --prompt-file audit.md
```

2/3-Piece는 구현자와 다른 제공사를 선택한다. 1-Piece 검증은 신규 세션에서 시작한다. Claude 디자인 검수에만 필요에 따라 `--ui-ux`를 추가한다.
