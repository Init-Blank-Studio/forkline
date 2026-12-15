<div align="center">

<img src="docs/logo.svg" width="96" alt="Forkline">

# Forkline

[![npm](https://img.shields.io/npm/v/forkline.svg)](https://www.npmjs.com/package/forkline)

**Git hält den Code fest. Forkline zeigt, warum du dich für einen Weg entschieden hast.**

[English](README.md) · [简体中文](README.zh-CN.md) · **Deutsch** · [日本語](README.ja.md) · [Español](README.es.md) · [Français](README.fr.md) · [한국어](README.ko.md) · [Русский](README.ru.md)

<img src="docs/demo.gif" width="820" alt="Git hält den Code fest. Forkline zeigt, warum du dich für einen Weg entschieden hast.">

</div>

Ein Ansatz scheitert nach vielen Arbeitsschritten. Was sprach damals gegen Plan B? Forkline zeigt die Alternativen und ihre Begründungen, auch wenn du inzwischen mit einem anderen Agenten arbeitest.

## 1. Einrichtung mit einem KI-Agenten

> Richte Forkline für dieses Projekt gemäß https://github.com/Init-Blank-Studio/forkline/blob/main/AGENT_SETUP.md ein und öffne die Karte.

## 2. Desktop-App ausprobieren

[Download](https://github.com/Init-Blank-Studio/forkline/releases/latest) für Windows x64 (`.exe`) oder Linux x86_64 (`.AppImage`). Die Pakete sind nicht signiert. Unter Linux macht `chmod +x Forkline-*.AppImage` die Datei ausführbar.

Wähle beim ersten Start deine Sprache. Über das Buchsymbol oben rechts kannst du die sechs Animationen erneut ansehen.

Wähle oben **Deutsch**, klicke auf **Demo testen** und drücke die Leertaste. Öffne eine gescheiterte Option und kopiere die Anweisung für den nächsten Agenten. Bei jedem Start der Demo wird das Beispiel zurückgesetzt.

## 3. Manuell installieren

Führe diese Befehle mit Node.js 18+ und npm im Projektordner aus. Unter macOS startest du die App ebenfalls über die CLI.

```bash
npm install -g forkline
forkline setup
forkline init
forkline ui
```

Mit `forkline setup --dry-run` kannst du die Änderungen vorab prüfen. Starte die Agenten nach der Einrichtung neu, damit sie den MCP-Server laden. Beim ersten Start lädt `forkline ui` bei Bedarf Electron über `npx`.

## Mit der Karte arbeiten

Drücke **?** für die Tastenkürzel. **A** räumt die Karte auf, **H** springt zwischen den Zweigenden. Verbinde mehrere Wege mit demselben Ziel. Über **Exportieren** kannst du Mermaid für einen Pull Request kopieren oder ein PNG speichern.

**F5** aktualisiert den Verlauf. Ein Rechtsklick auf das Aktualisierungssymbol öffnet den Zeitplan für das jeweilige Projekt. Alle 3 oder 5 Minuten können neue Gesprächsauszüge und Knotentitel zur Auswertung an die jeweilige CLI von Claude Code, Codex oder Antigravity gehen. Das verbraucht Kontingent des angemeldeten Kontos.

Ereignisse stehen in `.forkline/events.jsonl`, die Anordnung der Karte bleibt lokal. `forkline backfill` hilft beim Nachtragen früherer Entscheidungen.

```bash
forkline show --lang de
forkline resume
forkline context D1.A
forkline export --md
```

[Protokoll](docs/PROTOCOL.md) · [Vollständige Dokumentation auf Englisch](README.md) · [MIT](LICENSE)
