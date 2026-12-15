<div align="center">

<img src="docs/logo.svg" width="96" alt="Forkline">

# Forkline

[![npm](https://img.shields.io/npm/v/forkline.svg)](https://www.npmjs.com/package/forkline)

**Git은 코드를 기록합니다. Forkline은 선택하지 않은 대안과 그 이유도 기억합니다.**

[English](README.md) · [简体中文](README.zh-CN.md) · [Deutsch](README.de.md) · [日本語](README.ja.md) · [Español](README.es.md) · [Français](README.fr.md) · **한국어** · [Русский](README.ru.md)

<img src="docs/demo.gif" width="820" alt="Git은 코드를 기록합니다. Forkline은 선택하지 않은 대안과 그 이유도 기억합니다.">

</div>

여러 차례 작업한 뒤 처음 선택한 방법이 실패했다면, 왜 다른 방법을 보류했는지 확인해 보세요. 이전 결정을 찾아 다른 에이전트에게 맥락을 그대로 전달할 수 있습니다.

## 1. AI 에이전트에게 설정 요청하기

> https://github.com/Init-Blank-Studio/forkline/blob/main/AGENT_SETUP.md 지침에 따라 이 프로젝트에 Forkline을 설정하고 지도를 열어 주세요.

## 2. 데스크톱 앱 체험하기

[다운로드 페이지](https://github.com/Init-Blank-Studio/forkline/releases/latest)에서 Windows x64(`.exe`) 또는 Linux x86_64(`.AppImage`) 파일을 선택하세요. 설치 파일에는 코드 서명이 없습니다. Linux에서는 `chmod +x Forkline-*.AppImage`로 실행 권한을 부여하세요.

처음 실행할 때 언어를 선택하세요. 오른쪽 위 책 아이콘을 누르면 여섯 가지 동작을 다시 볼 수 있습니다.

상단에서 **한국어** 를 선택하고 **예제 체험** 을 누른 다음 스페이스바로 재생하세요. 실패한 선택지를 열면 이유를 확인하고 다른 에이전트에게 전달할 지침을 복사할 수 있습니다. 예제는 열 때마다 초기화됩니다.

## 3. 직접 설치하기

Node.js 18 이상과 npm을 설치하고 프로젝트 폴더에서 다음 명령을 실행하세요. macOS에서도 CLI로 앱을 실행할 수 있습니다.

```bash
npm install -g forkline
forkline setup
forkline init
forkline ui
```

`forkline setup --dry-run`으로 변경 사항을 미리 확인하세요. 설정 후 에이전트를 다시 시작하면 MCP 서버가 로드됩니다. 처음 실행할 때 Electron이 없으면 `forkline ui`가 `npx`를 통해 다운로드합니다.

## 지도 사용하기

**?** 키로 단축키를 확인하고 **A** 키로 지도를 정렬하세요. **H** 키를 누르면 각 분기의 마지막 노드로 이동합니다. 여러 분기를 한 단계로 합칠 수도 있습니다. 내보내기 메뉴에서 PR용 Mermaid 코드를 복사하거나 PNG로 저장하세요.

**F5** 키로 기록을 새로고침합니다. 새로고침 버튼을 우클릭하면 프로젝트별로 3분 또는 5분 간격을 설정할 수 있습니다. 미검토 대화 발췌문과 최근 노드 제목은 출처에 따라 Claude Code, Codex 또는 Antigravity CLI에 전달되며 해당 계정의 사용량이 차감됩니다.

이벤트는 `.forkline/events.jsonl`에 저장되고 지도 배치는 이 기기에만 저장됩니다. 이전 결정을 가져오려면 `forkline backfill`을 사용하세요.

```bash
forkline show --lang ko
forkline resume
forkline context D1.A
forkline export --md
```

[프로토콜](docs/PROTOCOL.md) · [영어 전체 문서](README.md) · [MIT](LICENSE)
