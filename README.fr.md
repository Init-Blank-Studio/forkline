<div align="center">

<img src="docs/logo.svg" width="96" alt="Forkline">

# Forkline

[![npm](https://img.shields.io/npm/v/forkline.svg)](https://www.npmjs.com/package/forkline)

**Git conserve le code. Forkline garde la trace des pistes écartées et des raisons de ce choix.**

[English](README.md) · [简体中文](README.zh-CN.md) · [Deutsch](README.de.md) · [日本語](README.ja.md) · [Español](README.es.md) · **Français** · [한국어](README.ko.md) · [Русский](README.ru.md)

<img src="docs/demo.gif" width="820" alt="Git conserve le code. Forkline garde la trace des pistes écartées et des raisons de ce choix.">

</div>

Après plusieurs séances de travail, la solution retenue échoue. Pourquoi aviez-vous écarté le plan B ? Retrouvez les alternatives et transmettez le contexte à un autre agent.

## 1. Confier la configuration à votre agent

> Configure Forkline pour ce projet en suivant https://github.com/Init-Blank-Studio/forkline/blob/main/AGENT_SETUP.md puis ouvre la carte.

## 2. Essayer l’application

[Téléchargez Forkline](https://github.com/Init-Blank-Studio/forkline/releases/latest) pour Windows x64 (`.exe`) ou Linux x86_64 (`.AppImage`). Les fichiers ne sont pas signés. Sous Linux, exécutez `chmod +x Forkline-*.AppImage`.

Choisissez votre langue au premier lancement. L’icône du livre en haut à droite permet de revoir les six animations.

Choisissez **Français** dans la barre du haut, cliquez sur **Essayer la démo** et appuyez sur la barre d’espace. Ouvrez une piste qui a échoué pour en comprendre la raison et copier une consigne pour un autre agent. La démo est réinitialisée à chaque lancement.

## 3. Installation manuelle

Avec Node.js 18 ou ultérieur et npm, lancez ces commandes dans le dossier du projet. Sous macOS, utilisez aussi la ligne de commande pour démarrer l’application.

```bash
npm install -g forkline
forkline setup
forkline init
forkline ui
```

Prévisualisez les changements avec `forkline setup --dry-run`. Redémarrez vos agents pour charger le serveur MCP. Au premier lancement, `forkline ui` télécharge Electron via `npx` si nécessaire.

## Utiliser la carte

Appuyez sur **?** pour consulter les raccourcis, **A** pour organiser la carte et **H** pour parcourir les extrémités des branches. Plusieurs branches peuvent converger vers une même étape. Dans **Exporter**, copiez le code Mermaid pour une pull request ou enregistrez une image PNG.

Appuyez sur **F5** pour actualiser l’historique. Un clic droit sur le bouton d’actualisation permet de programmer un intervalle de 3 ou 5 minutes par projet. Les extraits à examiner et les titres récents sont transmis à l’outil en ligne de commande correspondant de Claude Code, Codex ou Antigravity. Cette opération consomme le quota du compte connecté.

Les événements sont enregistrés dans `.forkline/events.jsonl`. La disposition de la carte reste sur cet appareil. Utilisez `forkline backfill` pour récupérer des décisions antérieures.

```bash
forkline show --lang fr
forkline resume
forkline context D1.A
forkline export --md
```

[Protocole](docs/PROTOCOL.md) · [Guide complet en anglais](README.md) · [MIT](LICENSE)
