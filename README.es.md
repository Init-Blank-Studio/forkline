<div align="center">

<img src="docs/logo.svg" width="96" alt="Forkline">

# Forkline

[![npm](https://img.shields.io/npm/v/forkline.svg)](https://www.npmjs.com/package/forkline)

**Git guarda el código. Forkline recuerda las alternativas que descartaste y por qué.**

[English](README.md) · [简体中文](README.zh-CN.md) · [Deutsch](README.de.md) · [日本語](README.ja.md) · **Español** · [Français](README.fr.md) · [한국어](README.ko.md) · [Русский](README.ru.md)

<img src="docs/demo.gif" width="820" alt="Git guarda el código. Forkline recuerda las alternativas que descartaste y por qué.">

</div>

Si una solución falla después de varias sesiones, ¿qué pasó con el plan B? Abre la decisión original, revisa los motivos y pasa el contexto a otro agente.

## 1. Pide a tu agente que lo configure

> Configura Forkline para este proyecto siguiendo https://github.com/Init-Blank-Studio/forkline/blob/main/AGENT_SETUP.md y abre el mapa.

## 2. Prueba la aplicación de escritorio

[Descarga](https://github.com/Init-Blank-Studio/forkline/releases/latest) la versión para Windows x64 (`.exe`) o Linux x86_64 (`.AppImage`). Los archivos no están firmados. En Linux, ejecuta `chmod +x Forkline-*.AppImage`.

Elige tu idioma al iniciar la aplicación por primera vez. El icono del libro arriba a la derecha abre la guía con seis animaciones.

Elige **Español** en la barra superior, pulsa **Probar demo** y presiona la barra espaciadora. Abre una opción fallida para consultar los motivos y copiar instrucciones para otro agente. La demo se restablece cada vez que la abres.

## 3. Instalación manual

Con Node.js 18 o posterior y npm instalados, ejecuta estos comandos desde la carpeta del proyecto. En macOS también puedes iniciar la aplicación desde la CLI.

```bash
npm install -g forkline
forkline setup
forkline init
forkline ui
```

Usa `forkline setup --dry-run` para revisar los cambios antes de aplicarlos. Reinicia los agentes para cargar el servidor MCP. Si hace falta, `forkline ui` descarga Electron mediante `npx` la primera vez.

## Trabajar con el mapa

Pulsa **?** para consultar los atajos, **A** para ordenar el mapa y **H** para recorrer los extremos de las ramas. Puedes conectar varias ramas al mismo destino. En **Exportar**, copia Mermaid para una solicitud de cambios o guarda un PNG.

Pulsa **F5** para actualizar el historial. Con un clic derecho en el botón de actualización puedes programar intervalos de 3 o 5 minutos por proyecto. Los fragmentos pendientes y los títulos recientes se envían a la CLI correspondiente de Claude Code, Codex o Antigravity y consumen cuota de la cuenta activa.

Los eventos se guardan en `.forkline/events.jsonl`. La distribución del mapa queda en tu dispositivo. Usa `forkline backfill` para recuperar decisiones anteriores.

```bash
forkline show --lang es
forkline resume
forkline context D1.A
forkline export --md
```

[Protocolo](docs/PROTOCOL.md) · [Guía completa en inglés](README.md) · [MIT](LICENSE)
