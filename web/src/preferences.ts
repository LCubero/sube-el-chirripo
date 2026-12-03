export function shouldReduceMotion(system: boolean, forced: boolean): boolean {
  return system || forced;
}
