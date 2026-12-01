import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const migrationPath = resolve(
  process.cwd(),
  'supabase/migrations/20261201000000_limite_30min_cajero_pedidos.sql',
);

function readMigration() {
  return readFileSync(migrationPath, 'utf8');
}

describe('seguridad límite de 30 minutos para cajero', () => {
  it('define assert_sale_edit_window solo para rol cashier con intervalo de 30 minutos', () => {
    const sql = readMigration();
    expect(sql).toContain("if p_role = 'cashier'");
    expect(sql).toContain("interval '30 minutes'");
    expect(sql).toContain("errcode = '42501'");
  });

  it('aplica la ventana en editar_venta, cancelar_venta y actualizar_pago_venta', () => {
    const sql = readMigration();
    const calls = sql.match(/perform public\.assert_sale_edit_window\(/g) || [];
    expect(calls).toHaveLength(3);
    expect(sql).toContain('create or replace function public.editar_venta(');
    expect(sql).toContain('create or replace function public.cancelar_venta(');
    expect(sql).toContain('create or replace function public.actualizar_pago_venta(');
  });

  it('cierra permisos públicos y otorga execute solo a authenticated', () => {
    const sql = readMigration();
    expect(sql).toContain('revoke all on function public.assert_sale_edit_window(text, timestamptz, text) from public, anon;');
    expect(sql).toContain('revoke all on function public.editar_venta(uuid, uuid, jsonb, jsonb, text, uuid) from public, anon;');
    expect(sql).toContain('grant execute on function public.editar_venta(uuid, uuid, jsonb, jsonb, text, uuid) to authenticated;');
    expect(sql).toContain('revoke all on function public.cancelar_venta(uuid, uuid, jsonb, text, boolean) from public, anon;');
    expect(sql).toContain('grant execute on function public.cancelar_venta(uuid, uuid, jsonb, text, boolean) to authenticated;');
    expect(sql).toContain('revoke all on function public.actualizar_pago_venta(uuid, uuid, text, numeric, numeric) from public, anon;');
    expect(sql).toContain('grant execute on function public.actualizar_pago_venta(uuid, uuid, text, numeric, numeric) to authenticated;');
  });
});
