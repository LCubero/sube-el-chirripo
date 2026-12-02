# Sube el Chirripó

Minijuego en Stellar para el Pura Vida Arcade (Pura Vida Bootcamp, campamento 03). Subes el Chirripó de campamento en campamento: en cada turno decides cuánto arriesgar, esquivas derrumbes y tratas de plantar tu bandera en la cumbre en la menor cantidad de turnos.

- **Jugar:** https://lcubero.github.io/sube-el-chirripo/
- **Contrato en Testnet:** [`CDSLBCHG5G4L2PHCALE5IK6POHJCHBCP4DF6XNKUUTLNCB6LTLKIIT2T`](https://stellar.expert/explorer/testnet/contract/CDSLBCHG5G4L2PHCALE5IK6POHJCHBCP4DF6XNKUUTLNCB6LTLKIIT2T)

Todo pasa en Testnet: no hay dinero real.

## Cómo se juega

1. Instala la wallet [Varial](https://varialwallet.com/), cámbiala a **Testnet** y pide XLM de prueba (Friendbot). El XLM solo paga la comisión de la red.
2. Abre el juego y pulsa **Conectar con Varial**.
3. Elige un sendero y firma el turno. El contrato tira un dado de 6 caras:

   | Sendero | Sube | Derrumbe si el dado sale | Probabilidad | Si hay derrumbe |
   | --- | --- | --- | --- | --- |
   | **Seguro** | 1 campamento | 1 | 1 de 6 | Te quedas |
   | **Normal** | 2 campamentos | 1 o 2 | 1 de 3 | Te quedas |
   | **Atajo por la cresta** | 3 campamentos | 1, 2 o 3 | 1 de 2 | **Bajas 1** |

   Lejos de la cumbre conviene arriesgar; cerca, ir seguro.
4. La ruta es la del bootcamp: San Gerardo (1350 m) → Llano Bonito → Monte Sin Fe → Cuesta de los Arrepentidos → Base Crestones → Valle de los Conejos → **Cumbre del Chirripó (3821 m)**.
5. Al llegar a la cumbre plantas una **bandera** y empiezas una nueva subida. Tu **récord** es la subida con menos turnos: ¿puedes llegar en 2?
6. Ojo con el reloj: si pasa **~1 hora sin jugar, te bajas del cerro** y vuelves a San Gerardo.

La página tiene una sección «Cómo se juega» con estas reglas, modo oscuro y claro, y español e inglés.

## Las reglas viven en el contrato

| Función | Qué hace |
| --- | --- |
| `play(player, trail)` | Pide la firma del jugador (`require_auth`). El sendero debe ser 0, 1 o 2 (si no, error `InvalidTrail` = 1). El contrato tira el dado, aplica la tabla del sendero, cuenta el turno, guarda la subida y emite eventos. Devuelve el resultado: dado, derrumbe, campamento antes y después, turnos, banderas y récord. |
| `climb(player)` | Campamento actual, turnos de esta subida y hasta qué ledger sigue vigente. |
| `flags(player)` | Banderas del jugador. |
| `best(player)` | Récord: la subida con menos turnos (0 si aún no hay cumbre). |
| `total_summits()` | Cumbres de todos los jugadores. |

Eventos: `turn_played` (jugador, sendero, dado, derrumbe, campamento) y `summit` (jugador, banderas, turnos, récord).

El contrato no tiene administrador ni inicialización: no hay llaves especiales que proteger.

**Azar:** el dado sale de `env.prng()`. Ese generador sirve para un juego sin dinero, pero no para apuestas: su semilla es pública y los validadores podrían influirla. Por eso aquí no se apuesta nada. La página muestra el resultado de la **transacción enviada**, no el de la simulación, porque la simulación usa otra semilla.

## Cómo usé el TTL y por qué

En Stellar cada dato guardado paga renta y tiene un TTL (cuántos ledgers sigue vivo). Un ledger tarda ~5 s, así que un día son ~17 280 ledgers. Elegí el almacenamiento según **cuánto tiempo vale la pena guardar cada dato**:

| Dato | Almacenamiento | TTL | Por qué |
| --- | --- | --- | --- |
| Subida en curso (`Climb`: campamento, turnos y ledger de vencimiento) | `temporary` | 720 ledgers (~1 h), renovado en cada turno | Solo importa mientras juegas. Si lo abandonas, la red lo **borra sola**: no hay que pagar renta por subidas abandonadas. Es el almacenamiento más barato. |
| Banderas (`Flags`) y récord (`Best`) del jugador | `persistent` | Se extiende a ~30 días cuando le quedan menos de ~29 | Es tu récord: vale la pena conservarlo. Se renueva **mientras sigas jugando**, a lo sumo una vez al día, para no pagar extensiones de más. Si dejas de jugar, se archiva (no se pierde) y se restaura en tu siguiente turno; si la red lo pide, la página firma primero esa restauración. |
| Cumbres totales (`TotalSummits`) | `instance` | Igual que las banderas, en cada turno | Es un dato compartido de todo el juego. Al extender la instancia también se mantiene vivo el código del contrato. |

### Dos relojes

- **La regla del juego** ("si pasa ~1 h te bajas del cerro") se guarda como dato: `expires_ledger`. El contrato la revisa en cada turno.
- **El TTL** es la regla de la red y solo limpia lo que ya no sirve.

No uso el TTL como regla porque **cualquiera puede extender un TTL**. Si la regla dependiera de que el dato se borre, alguien podría mantener viva una subida vencida. Hay un test que comprueba justo eso: extiende el TTL más allá del plazo y verifica que el contrato igual te baja del cerro.

Los 720 ledgers de la subida coinciden con el TTL mínimo de `temporary` en Testnet, así que la entrada vive lo que la regla necesita y nada más.

**Decisión consciente:** las consultas (`climb`, `flags`, `total_summits`) no extienden el TTL. La página las hace como simulaciones, que no escriben nada en la red, así que una extensión ahí no tendría efecto. La renovación ocurre en los turnos, que es cuando el juego está en uso.

## Cómo está hecho

| Pieza | Tecnología |
| --- | --- |
| Contrato | Rust + `soroban-sdk` 30 (`contracts/sube-el-chirripo`) |
| Cliente del contrato | Bindings de TypeScript generados con `@stellar/stellar-sdk` 17 |
| Wallet | `@stellar/varial-sdk` |
| Página | Vite + TypeScript, sin framework. La montaña es un SVG dibujado en código: no hay imágenes ni CDN. |
| Publicación | GitHub Pages con GitHub Actions (`.github/workflows/deploy.yml`) |

```
contracts/sube-el-chirripo/src/
  lib.rs       reglas del juego y funciones públicas
  storage.rs   claves, TTL y por qué
  types.rs     Climb y Turn
  errors.rs    errores del contrato
  events.rs    eventos
  test.rs      pruebas (incluyen viajes en el tiempo del ledger)
web/           la página (ver web/README.md)
```

## Correrlo localmente

Requisitos: Rust con el target `wasm32v1-none`, el [Stellar CLI](https://developers.stellar.org/docs/tools/cli) y Node 26.

```bash
# Contrato
cargo test                  # 9 pruebas: tabla de senderos, auth, vencimiento, TTL, cumbre y récord
stellar contract build      # target/wasm32v1-none/release/sube_el_chirripo.wasm

# Desplegar tu propia copia en Testnet (opcional)
stellar keys generate mi-cuenta --network testnet --fund
stellar contract deploy --wasm target/wasm32v1-none/release/sube_el_chirripo.wasm \
  --source-account mi-cuenta --network testnet --alias sube-el-chirripo

# Página
cd web
npm ci
npm run dev
```

Si despliegas tu propia copia, cambia el id del contrato en `web/src/config.ts`.

## Límites conocidos

- Es un juego de Testnet sin apuestas: el azar del PRNG no sirve para dinero real.
- Si un turno queda pendiente más de lo que la página espera, la página lo avisa, pero no sigue esa transacción. Antes de volver a jugar, revisa tu cuenta en el explorador.
