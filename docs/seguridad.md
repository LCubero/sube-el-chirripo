# Seguridad y límites

## Antes de firmar

- La web comprueba que Varial está en Testnet y que la cuenta no cambió. Antes de enviar, verifica que la billetera no haya cambiado la transacción y que contenga una única firma válida de la cuenta esperada.
- El cliente agrega un margen sobre la simulación para instrucciones, bytes de lectura y escritura y comisión de recursos. Para `play` reserva además **0,2 XLM** reembolsables si no se usan. Si la comisión total (inclusión + recursos) supera **2 XLM de prueba**, la web no pide la firma. El tope se aplica por transacción, también a la restauración si hace falta.

## Si se pierde la confirmación

El juego muestra preparación, firma, envío y confirmación. El resultado mostrado viene de la transacción confirmada, no de la simulación. La transacción se construye con un plazo de 180 segundos; la espera inicial de confirmación es de hasta 60 segundos desde que se acepta el envío, seguida de una comprobación por hash de hasta 180 segundos si el envío o la confirmación quedaron en duda.

Si sigue sin conocerse el resultado, usa **Comprobar de nuevo** o el explorador. La web no reenvía la acción automáticamente y solo conserva una operación en duda en la pestaña. Una recuperación tardía no debe reemplazar la jugada más reciente mostrada. Si tienes varias pestañas abiertas, comprueba el estado de tu cuenta antes de volver a jugar.

## Si la mano cambió

`play` compara `expected` con la revisión efectiva `rev` de la mano, no con los turnos netos. Una revisión distinta produce `StaleTurn` aunque la carta aún esté disponible: la web refresca los datos y debes elegir de nuevo. El vencimiento cambia la revisión efectiva mientras el contrato aún puede ver la entrada vencida; después del borrado por TTL, esa revisión transitoria puede repetirse. No trates `rev` como un identificador permanente. Esta comprobación no se aplica a `abandon`, que actúa sobre la subida vigente al ejecutarse.

## Por qué el ranking es recreativo

El PRNG del contrato no ofrece garantías de imparcialidad para apuestas o premios. La **selección por reversión** implica que un resultado desfavorable puede descartarse al revertir una operación, dejando registrados solo resultados favorables. Los validadores también podrían influir en el azar del ledger. Ni la revisión de mano ni la apertura determinista eliminan esos riesgos. Juega con XLM de prueba y no uses el ranking para decidir premios o dinero real.

Código: [transacciones](../web/src/tx.ts), [wallet](../web/src/wallet.ts), [recuperación y controles](../web/src/main.ts).
