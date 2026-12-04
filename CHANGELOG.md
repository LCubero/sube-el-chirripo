# Historial de cambios

Cambios del juego por versión, en estilo [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/). Las fechas son las de los commits, no las de publicación en Testnet ni en Pages.

## [5.2] — 2026-12-04

### Añadido

- `clear_nick`: cada jugador puede quitar su apodo con su firma; también se borra de su fila del ranking (`45dff8f`, `c143ecd`).
- Contrato nuevo en Testnet `CAX6HHGJOGI6YZXBLSXSDF7YWDZ4JFVPT5LNNGK7EJE735AJXWXWQ7G4`; empieza sin partidas ni ranking.

## [5.1] — 2026-12-02

### Añadido

- Abandono de la subida sin cambiar la mano inicial y avistamientos de quetzales brillantes (`f1358d5`).

### Cambiado

- `play` comprueba la revisión de mano. El 2026-12-03, la revisión pasó a exponerse como `rev`, separada del contador de turnos (`f1358d5`, `d38fce5`).
- **Web, lote A · 2026-12-03:** guía de inicio, integración con v5.1, cartas verticales, mapa de 12 pasos y resumen de cumbre (`fda0f7f`).
- **Web, lote B · 2026-12-03:** nuevo menú de opciones, panel de datos opcional a la izquierda y rótulos de estadísticas más claros (`d044eef`).
- **Web, lote C · 2026-12-03:** cierre de diálogos al pulsar fuera, sonidos de jugada, desconexión en la cabecera y zona de cartas translúcida y centrada (`b472304`).

## [5] — 2026-12-02

### Añadido

- Ruta de 12 pasos, mazo ponderado de siete cartas, tres cartas distintas por mano y apodo en el contrato. La mano inicial se determina por dirección y número de cumbres (`b68db7e`, `55151c6`).

## [4] — 2026-12-02

### Añadido

- Mano de senderos, carta Acampar y estadísticas por jugador (`3269b06`).
- Juego a pantalla completa con mano y paneles de estadísticas (`d9494eb`); ajustes de estado y rótulos (`e0fdd4b`).

## [3] — 2026-12-02

### Añadido

- Ranking, estilos de bandera y quetzales (`c9267a7`, `f8c0e67`).
- Web con estados de transacción, restauración de datos archivados, recuperación de envíos dudosos, prueba de navegador y efectos con sonido opcional (`735818b`, `4676dfb`, `f4b9066`, `990a92f`, `78eb042`).

### Corregido

- Claves de escritura estables frente al azar y margen de recursos en la web (`c9267a7`, `d59e5a5`, `735818b`).

## [2] — 2026-12-02

### Añadido

- Senderos con riesgos y avances distintos y récord de menos turnos (`d698db1`).
- Web con reglas visibles, temas e idiomas (`28eb79f`).

## [1] — 2026-12-02

### Añadido

- Primera subida con derrumbes, banderas, eventos y política de TTL (`9017d30`, `1883786`, `00acd38`).
- Primera web con Varial en Testnet y publicación con GitHub Pages (`bc54b35`, `6ca440a`, `1d00c5a`).
