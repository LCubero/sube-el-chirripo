# Desarrollo y publicación

## Comprobaciones locales

Desde la raíz, con Rust, el target `wasm32v1-none` y Stellar CLI:

```bash
cargo test
stellar contract build
```

Las pruebas del contrato cubren, entre otros casos, vencimiento, limpieza por TTL, revisión de mano, bonus y claves tocadas por una jugada. Para regenerar el cliente TypeScript, sigue la [guía del frontend](../web/README.md#regenerar-el-cliente-del-contrato).

Con Node 26, desde la raíz:

```bash
cd web
npm ci
npm test
npm run build
npm run preview
```

La compilación comprueba TypeScript y genera `web/dist/`. Para modo desarrollo usa `npm run dev` en vez de `preview`. Vite sirve el juego bajo `/sube-el-chirripo/`.

## Prueba de navegador en Testnet

Desde `web/`, con Chromium de Playwright instalado (`npx playwright install chromium`), ejecuta `npm run e2e`. Para ejecutar la prueba real, inyecta `E2E_SECRET` en el entorno del proceso desde un gestor de secretos o un mecanismo local seguro. Usa solo una cuenta de pruebas de Testnet con XLM de prueba. No pegues la clave en comandos, archivos del repo, capturas ni logs. Sin la variable, el caso de prueba se omite.

La prueba envía transacciones reales en Testnet. El modo `e2e` sustituye Varial por un firmante de prueba y compila en `web/dist-e2e/`; no publiques ese directorio. El runner pasa la clave al navegador de prueba, no al servidor de vista previa. Las trazas y el vídeo están desactivados.

Código: [prueba de navegador](../web/e2e/play.spec.ts), [configuración de Playwright](../web/e2e/playwright.config.ts) y [modos de Vite](../web/vite.config.ts).

## GitHub Pages

El [workflow](../.github/workflows/deploy.yml) se ejecuta al hacer push a `main` o al iniciarlo manualmente. Instala con `npm ci`, compila con `npm run build` y publica únicamente `web/dist/`. No despliega el contrato: la web toma su dirección de [la configuración de Testnet](../web/src/config.ts).
