# API del contrato v5.1

El contrato Soroban decide las reglas y los resultados. No tiene administrador ni método de inicialización. En las firmas de abajo se omite `Env`, que proporciona Soroban.

## Consultas

| Función | Devuelve |
| --- | --- |
| `climb(player)` | Paso (`camp`), plazo (`expires_ledger`), turnos netos, revisión de mano (`rev`), mano y estado de los bonus. Si no hay subida vigente, devuelve el estado inicial. |
| `player(player)` | Ficha: banderas, récord (0 si no hay cumbre), quetzales y brillantes, estilo, turnos acumulados, derrumbes, acampadas, bajadas, usos de bonus y apodo. También expone la revisión efectiva. |
| `get_nick(player)` | Apodo o cadena vacía. |
| `totals()` | Cumbres y turnos globales. Los turnos acumulados cuentan las jugadas que cuestan turno y no se reducen con Borrar. |
| `leaderboard()` | Top 10: jugador, mejor marca, banderas, quetzales, estilo y apodo. |

## Acciones (requieren autorización de `player`)

| Función | Efecto |
| --- | --- |
| `play(player, card, expected)` | Juega una carta de la mano si `expected` coincide con `climb(player).rev`, no con el contador de turnos. Devuelve `Turn`: carta, dado (0 si no hubo tirada), derrumbe, pasos anterior y nuevo, mano siguiente, plazo, turnos, cumbre, banderas, récord y avistamiento (`quetzal`, `shiny`, total de quetzales). |
| `abandon(player)` | Borra la subida vigente y suma una bajada. Sin subida vigente, no hace nada. |
| `set_flag(player, style)` | Guarda un estilo de 0 a 5 y actualiza la fila del jugador si está en el ranking. |
| `set_nick(player, nick)` | Guarda un apodo público, no único, y actualiza la fila si existe. Acepta 3–16 caracteres ASCII (`A–Z`, `a–z`, `0–9`, espacio, `_`, `-`) después de quitar los espacios de los extremos. No uses datos personales. |
| `clear_nick(player)` | Quita el apodo del perfil y lo deja vacío en la fila del ranking, si existe. Renueva el TTL del perfil y de la instancia con los mismos umbrales que `set_nick`. Si no hay apodo, no cambia nada, pero igual requiere autorización. |

## Errores del contrato

| Código | Error | Causa |
| ---: | --- | --- |
| 1 | `InvalidTrail` | ID de carta fuera de 0–6. |
| 2 | `InvalidFlag` | Estilo fuera de 0–5. |
| 3 | `CardNotInHand` | La carta no está en la mano actual. |
| 4 | `InvalidNick` | Apodo inválido. |
| 5 | `StaleTurn` | La revisión esperada no coincide; no se juega la carta. |

## Eventos

| Evento | Datos además del jugador (tema indexado) |
| --- | --- |
| `turn_played` | `card`, `rested`, `roll`, `landslide`, `camp`, `quetzal`. El indicador `shiny` está en el retorno, no en este evento. |
| `summit` | `flags`, `turns`, `best`. |
| `flag_set` | `style`. |

Fuente: [implementación](../contracts/sube-el-chirripo/src/lib.rs), [tipos](../contracts/sube-el-chirripo/src/types.rs), [errores](../contracts/sube-el-chirripo/src/errors.rs) y [eventos](../contracts/sube-el-chirripo/src/events.rs).
