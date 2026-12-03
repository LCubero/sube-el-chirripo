# TTL: separar el reloj del juego del de la red

El **plazo del juego** se guarda en `expires_ledger`: la subida sigue vigente hasta ese ledger inclusive. Después, el contrato te devuelve al paso 0 aunque la entrada siga viva. El **TTL** indica cuánto tiempo conserva la red la entrada; extenderlo por fuera no cambia el plazo del juego.

| Datos | Tipo | Política |
| --- | --- | --- |
| Subida: posición, mano, turnos, revisión, efectos y vencimiento | `temporary` | Cada jugada sin cumbre pone el plazo a 720 ledgers (~1 h) y extiende el TTL a 1440 (~2 h) si hace falta. La ventana adicional permite contar una bajada en la siguiente jugada exitosa si la entrada vencida aún existe. Tras el borrado, ya no se puede contar. Una cumbre o un abandono vigente eliminan la entrada. |
| Ficha: récord, estadísticas, estilo de bandera y apodo | `persistent` | Al escribir, se extiende a ~30 días cuando quedan menos de ~29. Si vence, puede archivarse y restaurarse. |
| Totales y top 10 | `instance` | Misma política de ~29/30 días para la instancia y su código: se aplica en jugadas, cambios de bandera o apodo y abandonos efectivos. |

Las conversiones son aproximadas: el código toma ~5 segundos por ledger (17 280 ledgers por día). Las lecturas no renuevan el TTL. Si la simulación pide restaurar una entrada archivada, la web solicita una firma para restaurarla antes de simular otra vez la acción.

## La lección del footprint

La simulación declara qué entradas puede tocar la transacción (su *footprint*). El azar de la ejecución puede dar otro resultado: si solo una cumbre escribe la ficha y la simulación no llega a ella, la red puede rechazar la escritura por estar fuera del footprint.

Por eso toda jugada exitosa lee y escribe las mismas entradas: subida (guardarla **o** borrarla), ficha e instancia (totales y ranking, aunque no cambie el ranking). Aun con las mismas claves, una cumbre puede escribir más bytes; la web reserva un [margen de recursos](seguridad.md).
