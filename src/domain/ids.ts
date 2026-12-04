let counter = 0;

/**
 * Gera um identificador único local.
 * `Date.now()` sozinho colide quando dois registros são criados no mesmo milissegundo
 * (ex.: item + movimentação na mesma ação), por isso combinamos tempo, contador e aleatório.
 */
export function createId(prefix: string): string {
  counter = (counter + 1) % 1_000_000;
  const time = Date.now().toString(36);
  const seq = counter.toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${time}${seq}${rand}`;
}
