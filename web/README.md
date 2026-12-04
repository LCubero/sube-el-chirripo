# Frontend de Sube el Chirripó

Desde `web/`, ejecuta `npm ci` y `npm run dev` para jugar localmente. El sitio usa Varial en Testnet. `npm run build` deja el sitio en `dist/` con la base de GitHub Pages `/sube-el-chirripo/`.

El juego usa el contrato v5.2 en Testnet: `CAX6HHGJOGI6YZXBLSXSDF7YWDZ4JFVPT5LNNGK7EJE735AJXWXWQ7G4`. Las partidas y los rankings de v4 y v5 siguen en sus contratos anteriores; no se migraron. El apodo es público y se guarda en el mismo contrato.

## Regenerar el cliente del contrato

Desde la raíz, compila con `stellar contract build` si falta el WASM. Luego, desde `web/` con las dependencias instaladas:

```sh
npx @stellar/stellar-sdk generate --wasm ../target/wasm32v1-none/release/sube_el_chirripo.wasm --output-dir src/bindings --contract-name sube-el-chirripo --overwrite
```

La aplicación importa directamente el código generado de `src/bindings/src/`. No se modifica ni se compila como paquete separado.

## Juego y ranking

- Cada carta se juega con la revisión de la mano que devolvió `climb()`. Si la mano cambió, el juego recarga los datos y te pide elegir de nuevo; no reintenta el movimiento.
- Abandonar cuenta como bajada y vuelve a la misma primera mano, sin bandera ni récord. No cambia el ranking.
- El ranking es recreativo. Las reglas no eliminan el riesgo de selección por reversión en transacciones ni la posible influencia del validador sobre el azar del ledger. No uses este ranking para premios o competencias con dinero.
- En la cumbre, se muestran los avistamientos de la subida si esta pestaña pudo seguirla desde el inicio. El contrato registra los totales del jugador, pero no devuelve el desglose de una subida reanudada desde otra sesión.
