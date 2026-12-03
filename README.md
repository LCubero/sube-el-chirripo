# Sube el Chirripó

Minijuego de cartas en Stellar: sube del paso 0 a la cumbre en el paso 12 y planta tu bandera en la menor cantidad de turnos. El contrato reparte las cartas, aplica las reglas y guarda los resultados.

**[Jugar en Testnet](https://lcubero.github.io/sube-el-chirripo/)** · Sin apuestas ni dinero real.

## Cómo jugar

1. Abre Varial en **Testnet** y consigue XLM de prueba con Friendbot para pagar las comisiones.
2. Abre el juego y pulsa **Conectar con Varial**.
3. Elige una de las tres cartas de tu mano: toma un sendero o usa una carta de apoyo si te salió.
4. Firma en Varial y espera la confirmación: el contrato resuelve el movimiento y reparte la mano siguiente.
5. Juega antes de que se agote el reloj (~1 h desde la última jugada) o volverás al paso 0.
6. Al llegar a la cumbre, ganas una bandera. Puedes ver tu marca o empezar otra subida.

El ranking es **recreativo**: existe riesgo de selección por reversión y de influencia de validadores sobre el azar. No lo uses para premios ni apuestas. [Por qué](docs/seguridad.md).

## Contrato en Testnet

v5.1 · [`CBPCWJS62LVNAIOWTF3CAAUNA6MEFKBYNOSUG527DR23S6EY2VJQ2I73`](https://stellar.expert/explorer/testnet/contract/CBPCWJS62LVNAIOWTF3CAAUNA6MEFKBYNOSUG527DR23S6EY2VJQ2I73)

## TTL: qué dura y por qué

La subida dura **720 ledgers (~1 h)** por regla del juego. Su entrada temporal vive **1440 ledgers (~2 h)** para poder contar la bajada si vuelves tarde antes de que la red la borre. La ficha, los totales y el ranking se extienden a **~30 días** cuando les quedan menos de **~29**, para conservar los resultados mientras se usa el juego. [Cómo funciona el TTL](docs/ttl.md).

## Correrlo localmente

Con Node 26, desde la raíz:

```bash
cd web
npm ci
npm run dev
```

Abre la URL que indica Vite con la ruta `/sube-el-chirripo/`. La web local usa el contrato de Testnet configurado en [`web/src/config.ts`](web/src/config.ts).

## Documentación

- [Reglas y cartas](docs/reglas.md) — recorrido, probabilidades y efectos.
- [TTL y almacenamiento](docs/ttl.md) — caducidad, archivo y huella de datos.
- [API del contrato](docs/contrato.md) — funciones, errores y eventos.
- [Seguridad y límites](docs/seguridad.md) — firma, comisiones, recuperación y azar.
- [Desarrollo](docs/desarrollo.md) — pruebas, compilación y Pages.
- [Historial de cambios](CHANGELOG.md).
