type Locale = 'es' | 'en';

// Place names stay the same in both languages.
export const camps = [
  { altitude: 1350, lines: ['San Gerardo'] },
  { altitude: 2500, lines: ['Llano Bonito'] },
  { altitude: 3000, lines: ['Monte Sin Fe'] },
  { altitude: 3300, lines: ['Cuesta de los', 'Arrepentidos'] },
  { altitude: 3400, lines: ['Base Crestones'] },
  { altitude: 3500, lines: ['Valle de los', 'Conejos'] },
  { altitude: 3821, lines: ['Cumbre del', 'Chirripó'] },
].map(camp => ({ ...camp, name: camp.lines.join(' ') }));

const es = {
  title: 'Sube el Chirripó', eyebrow: 'Costa Rica · 3821 m', network: 'Testnet',
  intro: 'La ruta hacia la cumbre', subtitle: 'Un campamento a la vez.', range: 'Cordillera de Talamanca',
  stats: 'Estadísticas de la subida', camp: 'Campamento', time: 'Tiempo restante',
  flags: 'Tus banderas', total: 'Cumbres en total', turns: 'Turnos', best: 'Tu récord',
  game: 'Ruta y senderos', choose: 'Elige un sendero', chooseDetail: 'Más avance, más riesgo.',
  legend: 'Leyenda del mapa', position: 'Tu posición', done: 'Recorrido', ahead: 'Por recorrer',
  mapTitle: 'Ruta ilustrada al Chirripó', mapDescription: 'Ruta: {0}. Posición actual: {1}. Banderas: {2}.',
  altitude: '{0} m', minutes: '≈ {0} min', empty: '—',
  connect: 'Conectar con Varial', connectShort: 'Conectar', disconnect: 'Desconectar', refresh: 'Actualizar',
  install: 'Instalar la extensión Varial', friendbot: 'Obtener XLM de prueba con Friendbot',
  language: 'Idioma', dark: 'Modo oscuro', light: 'Cambiar a modo claro', darkTooltip: 'Cambiar a modo oscuro',
  sound: 'Sonido', soundOn: 'Activar sonido', soundOff: 'Silenciar sonido',
  rules: 'Cómo se juega', goal: 'Llega a la cumbre (campamento 6). Elige un sendero por turno: si no hay derrumbe, avanzas sin pasar de la cumbre.',
  trail: 'Sendero', gain: 'Avance', risk: 'Derrumbe', effect: 'Si hay derrumbe',
  safe: 'Seguro', normal: 'Normal', shortcut: 'Atajo', odds: '1 de {0}', stay: 'Te quedas', down: 'bajas 1',
  caption: '{0} · derrumbe {1}',
  downRule: 'Bajas 1 (mínimo 0)',
  expiry: 'Si pasas ~1 h (720 ledgers) sin jugar, vuelves a San Gerardo.',
  recordRule: 'Cada cumbre te da una bandera y reinicia la subida. Tu récord es la cumbre que lograste en menos turnos.',
  random: 'El azar lo pone el contrato (PRNG de Soroban). Testnet, sin dinero real.',
  footer: 'Testnet · sin dinero real', contract: 'Contrato',
  disconnected: 'Conecta tu billetera para jugar', disabled: 'Los senderos se activan al conectar con Varial.',
  connected: 'Billetera conectada.', consulted: 'Consulta de la partida.',
  missing: 'No encontramos Varial. Instala o activa la extensión para jugar.',
  walletFailed: 'No pudimos acceder a Varial.', wrongNetwork: 'Cambia a Testnet en Varial para jugar.',
  networkFailed: 'No pudimos comprobar la red de Varial.', statsFailed: 'No pudimos actualizar los datos de Testnet.',
  preparing: '1. Preparando turno', signature: '2. Firma en Varial', sending: '3. Enviando', confirming: '4. Confirmando (~5 s)',
  signatureRejected: 'Rechazaste la firma en Varial. No se envió la transacción.',
  restoreRequired: 'Hay datos archivados en Testnet. Debes restaurarlos antes de jugar o guardar la bandera.',
  simulationFailed: 'Falló la simulación ({0}).', resourceFailed: 'Recursos insuficientes o huella inválida ({0}).',
  invalidFlag: 'El contrato rechazó el diseño de bandera.', flagSaved: 'Bandera guardada.',
  board: 'Tabla de cumbres', boardEmpty: 'Aún no hay cumbres. ¡Sé la primera persona en llegar!',
  boardLoading: 'Consultando la tabla de Testnet…', boardFailed: 'No pudimos consultar la tabla de cumbres.',
  rank: 'Puesto', climber: 'Jugador', bestTurns: 'Mejor en turnos', flagCount: 'Banderas', you: 'Tú',
  picker: 'Elige tu bandera', saveFlag: 'Guardar bandera', quetzals: 'Quetzales', sighting: '¡Viste un quetzal! (1 de 20)',
  ochre: 'Ocre', lagoon: 'Laguna', frailejon: 'Frailejón', paramo: 'Páramo', mist: 'Niebla', costaRica: 'Costa Rica',
  boardRule: 'La tabla muestra hasta 10 jugadores: menos turnos primero; en empate, más banderas y luego más quetzales.',
  flagRule: 'Elige un diseño y guárdalo para mostrarlo en el mapa y en la tabla.',
  quetzalRule: 'En un turno sin derrumbe, tienes 1 de 20 posibilidades de ver un quetzal.' ,
  unfunded: 'No encontramos tu cuenta en Testnet. Si aún no está financiada, pide XLM de prueba con Friendbot.',
  pending: 'Seguimos comprobando la transacción ({0}). No se reenviará.',
  expired: 'La firma llegó después del vencimiento. No se envió la transacción.',
  outcomeUnknown: 'Resultado sin confirmar.', recoveryWarning: 'No pudimos confirmar tu turno anterior. Revisa el explorador antes de jugar.',
  recheck: 'Comprobar de nuevo', explorer: 'Ver transacción',
  transactionExpired: 'La transacción venció sin confirmarse. Ya puedes volver a intentarlo.',
  transactionConfirmed: 'Transacción confirmada.', restoreConfirmed: 'Restauración confirmada. Ya puedes volver a intentarlo.',
  feeTooHigh: 'La comisión supera el límite de 2 XLM. No se solicitó la firma ({0}).',
  walletTimeout: 'Varial no respondió a tiempo. Abre la extensión y vuelve a intentarlo.',
  unconfirmed: 'No pudimos confirmar el turno. Revisa la firma y la red en Varial, y actualiza los datos antes de volver a jugar.',
  invalidTrail: 'El contrato rechazó el sendero.',
  detectError: 'No pudimos detectar Varial.', accessError: 'No se concedió acceso a la billetera.',
  addressError: 'Varial no devolvió una dirección.', disconnectError: 'No pudimos desconectar Varial.',
  networkError: 'No pudimos consultar la red de Varial.', accountError: 'No pudimos consultar la cuenta activa en Varial.',
  changedAccount: 'Cambiaste de cuenta en Varial. Desconecta y vuelve a conectar.',
  signError: 'No se firmó la transacción en Varial.', signerError: 'Varial no devolvió una firma de la cuenta conectada.',
  roll: 'Dado: {0} · {1}', summit: '¡Cumbre en {0} turnos! Plantaste tu bandera #{1} · Tu récord: {2}',
  climbOne: '¡Sendero seguro! Subiste 1 campamento, a {0}', climbMany: '¡Sendero seguro! Subiste {0} campamentos, a {1}',
  slideDown: 'Derrumbe en el atajo: bajaste a {0}', slideStay: 'Derrumbe ({0}): te quedas en {1}',
};
export type Message = keyof typeof es;

const en: Record<Message, string> = {
  title: 'Climb Chirripó', eyebrow: 'Costa Rica · 3821 m', network: 'Testnet',
  intro: 'The route to the summit', subtitle: 'One camp at a time.', range: 'Cordillera de Talamanca',
  stats: 'Climb statistics', camp: 'Camp', time: 'Time left', flags: 'Your flags', total: 'Total summits', turns: 'Turns', best: 'Your best',
  game: 'Route and trails', choose: 'Choose a trail', chooseDetail: 'Climb farther, take more risk.',
  legend: 'Map legend', position: 'Your position', done: 'Completed', ahead: 'Ahead',
  mapTitle: 'Illustrated route up Chirripó', mapDescription: 'Route: {0}. Current position: {1}. Flags: {2}.',
  altitude: '{0} m', minutes: '≈ {0} min', empty: '—',
  connect: 'Connect with Varial', connectShort: 'Connect', disconnect: 'Disconnect', refresh: 'Refresh',
  install: 'Install the Varial extension', friendbot: 'Get test XLM with Friendbot',
  language: 'Language', dark: 'Dark mode', light: 'Switch to light mode', darkTooltip: 'Switch to dark mode',
  sound: 'Sound', soundOn: 'Enable sound', soundOff: 'Mute sound',
  rules: 'How to play', goal: 'Reach the summit (camp 6). Pick a trail each turn. If there is no landslide, climb without going past the summit.',
  trail: 'Trail', gain: 'Gain', risk: 'Landslide', effect: 'If it slides',
  safe: 'Safe', normal: 'Normal', shortcut: 'Shortcut', odds: '1 in {0}', stay: 'Stay put', down: 'drop 1',
  caption: '{0} · landslide {1}', downRule: 'Drop 1 (minimum 0)',
  expiry: 'If you go ~1 h (720 ledgers) without playing, you return to San Gerardo.',
  recordRule: 'Each summit earns a flag and restarts the climb. Your best is the fewest turns you took to reach the summit.',
  random: 'Randomness comes from the contract (Soroban PRNG). Testnet, no real money.',
  footer: 'Testnet · no real money', contract: 'Contract',
  disconnected: 'Connect your wallet to play', disabled: 'Trails unlock when you connect with Varial.',
  connected: 'Wallet connected.', consulted: 'Climb checked.',
  missing: 'Varial was not found. Install or enable the extension to play.',
  walletFailed: 'Could not access Varial.', wrongNetwork: 'Switch to Testnet in Varial to play.',
  networkFailed: 'Could not check the Varial network.', statsFailed: 'Could not update Testnet stats.',
  preparing: '1. Preparing turn', signature: '2. Sign in Varial', sending: '3. Sending', confirming: '4. Confirming (~5 s)',
  signatureRejected: 'You rejected the signature in Varial. The transaction was not sent.',
  restoreRequired: 'Some Testnet data is archived. Restore it before playing or saving your flag.',
  simulationFailed: 'Simulation failed ({0}).', resourceFailed: 'Insufficient resources or invalid footprint ({0}).',
  invalidFlag: 'The contract rejected that flag design.', flagSaved: 'Flag saved.',
  board: 'Summit leaderboard', boardEmpty: 'No summits yet. Be the first to reach the top!',
  boardLoading: 'Loading the Testnet leaderboard…', boardFailed: 'Could not load the summit leaderboard.',
  rank: 'Rank', climber: 'Player', bestTurns: 'Best turns', flagCount: 'Flags', you: 'You',
  picker: 'Choose your flag', saveFlag: 'Save flag', quetzals: 'Quetzals', sighting: 'You spotted a quetzal! (1 in 20)',
  ochre: 'Ochre', lagoon: 'Lagoon', frailejon: 'Frailejón', paramo: 'Páramo', mist: 'Mist', costaRica: 'Costa Rica',
  boardRule: 'Up to 10 players are ranked by fewest turns, then most flags, then most quetzals.',
  flagRule: 'Choose and save a flag design to show it on the map and leaderboard.',
  quetzalRule: 'On a turn without a landslide, you have a 1 in 20 chance of spotting a quetzal.',
  unfunded: 'Could not find your Testnet account. If it is not funded yet, request test XLM with Friendbot.',
  pending: 'Still checking the transaction ({0}). It will not be resent.',
  expired: 'The signature arrived after expiry. The transaction was not sent.',
  outcomeUnknown: 'Outcome unconfirmed.', recoveryWarning: 'We could not confirm your previous turn. Check the explorer before playing.',
  recheck: 'Check again', explorer: 'View transaction',
  transactionExpired: 'The transaction expired without confirmation. You can try again now.',
  transactionConfirmed: 'Transaction confirmed.', restoreConfirmed: 'Restore confirmed. You can try again now.',
  feeTooHigh: 'The fee exceeds the 2 XLM limit. No signature was requested ({0}).',
  walletTimeout: 'Varial did not respond in time. Open the extension and try again.',
  unconfirmed: 'Could not confirm the turn. Check your signature and network in Varial, then refresh before playing again.',
  invalidTrail: 'The contract rejected that trail.',
  detectError: 'Could not detect Varial.', accessError: 'Wallet access was not granted.',
  addressError: 'Varial did not return an address.', disconnectError: 'Could not disconnect Varial.',
  networkError: 'Could not query the Varial network.', accountError: 'Could not query the active Varial account.',
  changedAccount: 'You switched accounts in Varial. Disconnect and reconnect.',
  signError: 'The transaction was not signed in Varial.', signerError: 'Varial did not return a signature from the connected account.',
  roll: 'Roll: {0} · {1}', summit: 'Summit in {0} turns! You planted flag #{1} · Your best: {2}',
  climbOne: 'Safe passage! You climbed 1 camp to {0}', climbMany: 'Safe passage! You climbed {0} camps to {1}',
  slideDown: 'Landslide on the shortcut: you dropped to {0}', slideStay: 'Landslide ({0}): you stayed at {1}',
};

export const trails = [
  { name: 'safe', gain: '+1', denominator: 6, descends: false },
  { name: 'normal', gain: '+2', denominator: 3, descends: false },
  { name: 'shortcut', gain: '+3', denominator: 2, descends: true },
] as const;

export function preference<T extends string>(key: string, fallback: T, alternative: T): T {
  try { return localStorage.getItem(key) === alternative ? alternative : fallback; }
  catch { return fallback; }
}
export function remember(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* Preferences still work for this visit. */ }
}
export let locale: Locale = preference('chirripo-language', 'es', 'en');
export function setLocale(next: Locale) {
  locale = next;
  remember('chirripo-language', locale);
}
export function t(key: Message, ...args: (string | number)[]) {
  return (locale === 'en' ? en : es)[key].replace(/\{(\d+)\}/g, (_, i) => String(args[Number(i)]));
}
