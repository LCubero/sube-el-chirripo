# Frontend de Sube el Chirripó

Desde `web/`, ejecuta `npm ci` y `npm run dev` para jugar localmente. El sitio usa Varial en Testnet. `npm run build` deja el sitio en `dist/` con la base de GitHub Pages `/sube-el-chirripo/`.

## Regenerar el cliente del contrato

Desde la raíz, compila con `stellar contract build` si falta el WASM. Luego, desde `web/` con las dependencias instaladas:

```sh
npx @stellar/stellar-sdk generate --wasm ../target/wasm32v1-none/release/sube_el_chirripo.wasm --output-dir src/bindings --contract-name sube-el-chirripo --overwrite
```

La aplicación importa directamente el código generado de `src/bindings/src/`. No se modifica ni se compila como paquete separado.
