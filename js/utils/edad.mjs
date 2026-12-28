function partes(fecha) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fecha);
  if (!match) throw new Error('La fecha no es válida.');
  const [ano, mes, dia] = match.slice(1).map(Number);
  const valor = new Date(Date.UTC(ano, mes - 1, dia));
  if (valor.getUTCFullYear() !== ano || valor.getUTCMonth() !== mes - 1 || valor.getUTCDate() !== dia) {
    throw new Error('La fecha no es válida.');
  }
  return valor;
}

function sumarMeses(fecha, meses) {
  const inicio = new Date(Date.UTC(fecha.getUTCFullYear(), fecha.getUTCMonth() + meses, 1));
  const ultimo = new Date(Date.UTC(inicio.getUTCFullYear(), inicio.getUTCMonth() + 1, 0)).getUTCDate();
  inicio.setUTCDate(Math.min(fecha.getUTCDate(), ultimo));
  return inicio;
}

export function fechaChile(instante = new Date()) {
  const valores = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(instante).map(({ type, value }) => [type, value]));
  return `${valores.year}-${valores.month}-${valores.day}`;
}

export function calcularEdad(nacimiento, fechaActual = fechaChile()) {
  const inicio = partes(nacimiento);
  const fin = partes(fechaActual);
  if (inicio > fin) throw new Error('La fecha de nacimiento no puede ser futura.');
  let anos = fin.getUTCFullYear() - inicio.getUTCFullYear();
  if (sumarMeses(inicio, anos * 12) > fin) anos--;
  const aniversario = sumarMeses(inicio, anos * 12);
  let meses = 0;
  while (meses < 11 && sumarMeses(aniversario, meses + 1) <= fin) meses++;
  const dias = (fin - sumarMeses(aniversario, meses)) / 86400000;
  return { anos, meses, dias };
}
