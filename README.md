# Sube el Chirripó

Elige tus cartas, esquiva derrumbes y planta tu bandera en el techo de Costa Rica en la menor cantidad de turnos.

**[Jugar en Testnet](https://lcubero.github.io/sube-el-chirripo/)** · Sin apuestas ni dinero real.

![Inicio de Sube el Chirripó: una persona camina hacia la cumbre entre orquídeas y un quetzal](docs/img/inicio.webp)

## Qué es

Un minijuego de cartas que convierte la ruta real de San Gerardo de Rivas a la cumbre del Chirripó en un tablero de 12 pasos. Firmas cada jugada con la billetera Varial y el contrato en Stellar reparte las cartas, decide el resultado y guarda tu marca.

## Cómo se juega

**Probar sin cuenta.** Pulsa **Conectar → Probar sin cuenta** para jugar una simulación sin firmas ni reloj. Las jugadas son locales y nada se guarda. Puedes ver el Ranking, pero tus subidas de prueba no cuentan; Perfil se muestra como cuando no estás conectado. Para cambiar a Varial, pulsa **Desconectar** (sin salir de tu pantalla) y elige **Conectar → Varial**.

1. **Conecta Varial.** Selecciona Testnet, consigue XLM de prueba con Friendbot para las comisiones y pulsa **Conectar → Varial** en Inicio.
2. **Elige una carta.** Tienes tres en la mano: toma un sendero o usa un apoyo si te salió.
3. **Juega y firma.** Pulsa **Jugar carta**, firma en Varial y espera la confirmación para ver el resultado y la mano siguiente.
4. **Llega al paso 12.** Tienes alrededor de una hora entre jugadas; si se agota el reloj, vuelves al paso 0. En la cumbre ganas una bandera y puedes ver tu marca o iniciar otra subida.

![Juego en Monte Sin Fe: el mapa marca el paso 4 de 12 y la mano muestra Seguro, Normal y Acampar](docs/img/juego.webp)

### Las siete cartas

El contrato tira un dado de **1 a 6** solo en los senderos. La tabla muestra los valores base, sin Guía ni Botas.

| Carta | Pasos sin derrumbe | Derrumbe si sale | Turnos netos | Efecto |
| --- | ---: | :---: | ---: | --- |
| Seguro | +1 | 1 | +1 | Con derrumbe, no te mueves. |
| Normal | +2 | 1–2 | +1 | Con derrumbe, no te mueves. |
| Atajo | +3 | 1–3 | +1 | Con derrumbe, retrocedes 1 paso, nunca por debajo de 0. |
| Acampar | 0 | Sin dado | +1 | Renueva el reloj y cambia la mano sin moverte. |
| Guía | 0 | Sin dado | 0 | Evita el derrumbe del próximo sendero; el dado se tira igual. |
| Borrar turno | 0 | Sin dado | −1 | Resta un turno sin bajar de 0. Solo una vez por subida. |
| Botas | 0 | Sin dado | +1 | Activa 3 cargas: cada jugada posterior que cuesta turno gasta una. Solo un sendero sin derrumbe gana +1 paso. |

**Ranking recreativo.** No lo uses para premios ni apuestas: es posible descartar un resultado por reversión y los validadores podrían influir en el azar. [Seguridad y límites](docs/seguridad.md#por-qué-el-ranking-es-recreativo).

## Vistazo al juego

Capturas del juego con datos de ejemplo, sin cuentas reales.

| Cartas | Perfil |
| :---: | :---: |
| ![Catálogo ilustrado de senderos y apoyos, con filtros por tipo de carta](docs/img/cartas.webp) | ![Perfil de ejemplo de Montañista con el selector de seis banderas](docs/img/perfil.webp) |
| **Guía** | **Juego en móvil** |
| ![Guía ilustrada para elegir sendero, calcular el riesgo y usar apoyos](docs/img/guia.webp) | <img src="docs/img/juego-movil.webp" width="225" alt="Juego en móvil: mapa del Chirripó arriba y tres cartas debajo"> |

## Ejecutar en local

Con **Node 26**, desde la raíz:

```bash
cd web
npm ci
npm run dev
```

Abre la URL de Vite con la ruta `/sube-el-chirripo/`. La web local usa el contrato de Testnet de [`web/src/config.ts`](web/src/config.ts).

## Contrato en Testnet

**v5.2** · [`CAX6HHGJOGI6YZXBLSXSDF7YWDZ4JFVPT5LNNGK7EJE735AJXWXWQ7G4`](https://stellar.expert/explorer/testnet/contract/CAX6HHGJOGI6YZXBLSXSDF7YWDZ4JFVPT5LNNGK7EJE735AJXWXWQ7G4) · [Transacción de despliegue](https://stellar.expert/explorer/testnet/tx/db8a2193f6795284f38d3a2b9a581d21528edaaccf508eb8a578131e0c4470bd)

### Reloj de juego y TTL

El reloj marca cuándo vence la subida. El TTL marca cuánto tiempo conserva la red los datos; no te da más tiempo para jugar.

| Qué dura | Plazo | Para qué |
| --- | --- | --- |
| Reloj de la subida | **720 ledgers (~1 h)** | Se renueva tras cada jugada confirmada sin cumbre. Si vence, vuelves al paso 0. |
| Registro temporal de la subida | **1440 ledgers (~2 h)** | Se extiende si hace falta. Permite contar una bajada en la siguiente jugada exitosa si la entrada vencida aún existe. |
| Ficha, instancia y código del contrato | De **~29** a **~30 días** | Se renuevan al escribir cuando quedan menos de ~29 días. Así se conservan la ficha, los totales y el ranking mientras se usa el juego. Consultar no renueva el TTL. |

## Documentación

- [Reglas y cartas](docs/reglas.md) — ruta, reparto y efectos.
- [TTL y almacenamiento](docs/ttl.md) — caducidad, archivo y restauración.
- [API del contrato](docs/contrato.md) — funciones, errores y eventos.
- [Seguridad y límites](docs/seguridad.md) — firmas, comisiones y recuperación.
- [Desarrollo](docs/desarrollo.md) — pruebas, compilación y publicación.
- [Historial de cambios](CHANGELOG.md) — novedades por versión.

## Hecho con

**Soroban y Rust** para el contrato · **Vite y TypeScript** para la web · **Varial** para las firmas · **GitHub Pages** para el sitio.
