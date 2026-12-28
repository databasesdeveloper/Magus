const { test } = require('node:test');
const assert = require('node:assert/strict');

test('calcula años, meses y días incluyendo bisiestos y fin de mes', async () => {
  const { calcularEdad } = await import('../js/utils/edad.mjs');
  assert.deepEqual(calcularEdad('2021-03-10', '2026-06-18'), { anos: 5, meses: 3, dias: 8 });
  assert.deepEqual(calcularEdad('2024-02-29', '2025-02-28'), { anos: 1, meses: 0, dias: 0 });
  assert.deepEqual(calcularEdad('2024-01-31', '2024-03-30'), { anos: 0, meses: 1, dias: 30 });
  assert.deepEqual(calcularEdad('2024-01-31', '2024-03-31'), { anos: 0, meses: 2, dias: 0 });
  assert.throws(() => calcularEdad('2026-01-01', '2025-12-31'), /futura/);
  assert.throws(() => calcularEdad('2023-02-29', '2025-01-01'), /válida/);
});

test('determina la fecha del documento en horario de Chile', async () => {
  const { fechaChile } = await import('../js/utils/edad.mjs');
  assert.equal(fechaChile(new Date('2026-01-01T02:00:00Z')), '2025-12-31');
});
