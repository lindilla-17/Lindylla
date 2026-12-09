import { prisma } from "@/lib/prisma";
import { euro, euroExacto, fecha } from "@/lib/format";
import { Page, PageHeader, StatCard, Panel, Badge, ActionLink, Empty } from "@/components/ui";
import { GastoToggle, GastoBorrar } from "@/components/GastoControles";
import { trimestreDeFecha } from "@/lib/fechas";
import { FiltroTrimestre } from "@/components/FiltroTrimestre";
import Link from "next/link";

export const dynamic = "force-dynamic";

// Cuando una factura mezcla varios tipos de IVA, lineasJson guarda el
// desglose — se muestra como texto explicativo al pasar el ratón/dedo.
function desgloseIva(lineasJson: string | null): string | undefined {
  if (!lineasJson) return undefined;
  try {
    const lineas: { base: number; pctIva: number }[] = JSON.parse(lineasJson);
    return lineas.map((l) => `${l.base.toFixed(2)}€ al ${l.pctIva}%`).join(" + ");
  } catch {
    return undefined;
  }
}

// Gastos de Lindilla (gorros): materiales, personal, logística, congresos...
export default async function GastosPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const soloPendientesFoto = params.foto === "pendiente";

  const todos = await prisma.gasto.findMany({ orderBy: { fecha: "desc" } });
  const pendientesFoto = todos.filter((g) => !g.archivo);

  // El año/trimestre "contable" (anoContable/trimestreContable) es el que
  // manda para agrupar: si una factura se sube tarde, de un trimestre ya
  // cerrado, se cuenta en el trimestre en curso para no perderla en ninguna
  // declaración ya presentada. Los gastos antiguos (antes de este campo) usan
  // su propia fecha como contable.
  const anoDe = (g: (typeof todos)[number]) => g.anoContable ?? g.fecha.getFullYear();
  const trimestreDe = (g: (typeof todos)[number]) => g.trimestreContable ?? trimestreDeFecha(g.fecha);

  // Años disponibles y año/trimestre seleccionados. Vista principal:
  // trimestre actual por defecto. "Pendientes de foto" ignora el periodo:
  // busca en todos los años a la vez, para encontrar justificantes sueltos.
  const anos = [...new Set(todos.map(anoDe))].sort((a, b) => b - a);
  const hoy = new Date();
  const sinFiltros = !params.ano && !params.trimestre;
  const anoActualTieneDatos = anos.includes(hoy.getFullYear());

  const anoParam = typeof params.ano === "string" ? parseInt(params.ano) : null;
  const anoSel = anoParam && anos.includes(anoParam) ? anoParam : sinFiltros && anoActualTieneDatos ? hoy.getFullYear() : anos[0] ?? hoy.getFullYear();

  const trimestreParam = params.trimestre;
  const trimestreSel =
    trimestreParam === "todos"
      ? null
      : typeof trimestreParam === "string" && ["1", "2", "3", "4"].includes(trimestreParam)
        ? parseInt(trimestreParam)
        : sinFiltros && anoActualTieneDatos
          ? trimestreDeFecha(hoy)
          : null;

  const gastos = soloPendientesFoto
    ? pendientesFoto
    : todos.filter((g) => anoDe(g) === anoSel && (trimestreSel === null || trimestreDe(g) === trimestreSel));

  const neto = gastos.reduce((s, g) => s + g.neto, 0);
  const iva = gastos.reduce((s, g) => s + g.iva, 0);
  const total = gastos.reduce((s, g) => s + g.importe, 0);
  const pagado = gastos.filter((g) => g.estado === "PAGADO").reduce((s, g) => s + g.importe, 0);

  return (
    <Page>
      <PageHeader
        title="Gastos"
        subtitle="Gastos de Lindilla (gorros): material, personal, logística, congresos..."
        action={<ActionLink href="/gastos/nueva">+ Nuevo gasto</ActionLink>}
      />

      <div className="mb-4">
        <Link
          href={soloPendientesFoto ? "/gastos" : "/gastos?foto=pendiente"}
          className={`inline-block px-4 py-1.5 rounded-full text-[13px] font-semibold border transition-colors ${
            soloPendientesFoto
              ? "bg-[var(--accent-soft)] border-[rgba(78,143,132,.4)] text-[var(--brand-teal-dark)]"
              : "border-[var(--border)] muted hover:bg-[var(--surface-2)]"
          }`}
        >
          📷 Pendientes de foto ({pendientesFoto.length})
        </Link>
      </div>

      {!soloPendientesFoto && (
        <FiltroTrimestre basePath="/gastos" anos={anos} anoSel={anoSel} trimestreSel={trimestreSel} />
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
        <StatCard label="Base sin IVA" value={euro(neto)} tone="sky" sub={`${gastos.length} gasto(s)`} />
        <StatCard label="IVA soportado" value={euro(iva)} tone="indigo" />
        <StatCard label="Total" value={euro(total)} />
        <StatCard label="Pagado" value={euro(pagado)} tone="green" sub={`Pendiente: ${euro(total - pagado)}`} />
      </div>

      <Panel title={`Listado (${gastos.length})`}>
        {gastos.length === 0 ? (
          <Empty>Aún no hay gastos registrados. Usa «+ Nuevo gasto» para dar de alta el primero.</Empty>
        ) : (
          <>
            {/* Tarjetas (móvil): todo visible de un vistazo, sin deslizar */}
            <div className="lg:hidden flex flex-col gap-3 p-3">
              {gastos.map((g) => (
                <div key={g.id} className="rounded-xl border border-[var(--border)] p-3.5 flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="muted text-[12px]">{fecha(g.fecha)} · {g.categoria}{g.tipo === "MIOS" && " · mío"}</div>
                      <div className="font-semibold text-[15px] truncate">{g.proveedor ?? g.concepto}</div>
                      {g.proveedor && <div className="muted text-[13px] truncate">{g.concepto}</div>}
                      {trimestreDe(g) !== trimestreDeFecha(g.fecha) && (
                        <div className="text-[11px] text-[var(--tone-indigo)] mt-0.5">
                          ⓘ Contabilizado en el {trimestreDe(g)}º trimestre (factura de trimestre ya cerrado)
                        </div>
                      )}
                    </div>
                    <Badge variant={g.estado === "PAGADO" ? "green" : "amber"}>
                      {g.estado === "PAGADO" ? "Pagado" : "Pendiente"}
                    </Badge>
                  </div>
                  <div className="flex items-baseline justify-between pt-1 border-t border-[var(--border-soft)]">
                    <span className="muted-2 text-[12px]">
                      {euroExacto(g.neto)} + IVA {euroExacto(g.iva)}
                      {desgloseIva(g.lineasJson) && <span className="block">({desgloseIva(g.lineasJson)})</span>}
                    </span>
                    <span className="font-bold text-[18px]">{euroExacto(g.importe)}</span>
                  </div>
                  {g.archivo ? (
                    <div className="text-[12px] text-[var(--tone-green)]">✓ {g.archivo}</div>
                  ) : (
                    <Link
                      href={`/gastos/${g.id}/foto`}
                      className="text-center rounded-lg bg-[var(--brand-teal-dark)] text-white text-[13px] font-semibold py-2"
                    >
                      📷 Subir foto del justificante
                    </Link>
                  )}
                  <div className="flex items-center justify-between pt-1">
                    <GastoToggle id={g.id} pagado={g.estado === "PAGADO"} />
                    <GastoBorrar id={g.id} etiqueta={g.proveedor ?? g.concepto} />
                  </div>
                </div>
              ))}
            </div>

            {/* Tabla (ordenador) */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Proveedor</th>
                    <th>Concepto</th>
                    <th>Categoría</th>
                    <th>Fecha</th>
                    <th className="text-right">Sin IVA</th>
                    <th className="text-right">IVA</th>
                    <th className="text-right">Total</th>
                    <th>Justificante</th>
                    <th>Estado</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {gastos.map((g) => (
                    <tr key={g.id}>
                      <td className="font-medium whitespace-nowrap">
                        {g.archivo ? (
                          g.proveedor ?? "—"
                        ) : (
                          <Link href={`/gastos/${g.id}/foto`} className="text-[var(--brand-teal-dark)] hover:underline" title="Falta la foto del justificante: pulsa para subirla">
                            📷 {g.proveedor ?? g.concepto}
                          </Link>
                        )}
                      </td>
                      <td className="muted text-[13px] max-w-[300px]">{g.concepto}</td>
                      <td className="muted text-[13px] whitespace-nowrap">
                        {g.categoria}
                        {g.tipo === "MIOS" && <span className="ml-1 text-[11px] muted-2">· mío</span>}
                      </td>
                      <td className="muted whitespace-nowrap">
                        {fecha(g.fecha)}
                        {trimestreDe(g) !== trimestreDeFecha(g.fecha) && (
                          <div className="text-[10px] text-[var(--tone-indigo)]" title="Factura de un trimestre ya cerrado: se cuenta en el trimestre en curso">
                            ⓘ {trimestreDe(g)}º trim.
                          </div>
                        )}
                      </td>
                      <td className="text-right whitespace-nowrap">{euroExacto(g.neto)}</td>
                      <td className="text-right whitespace-nowrap muted" title={desgloseIva(g.lineasJson)}>
                        {euroExacto(g.iva)}
                        {g.lineasJson && <span className="ml-1 text-[10px]">ℹ</span>}
                      </td>
                      <td className="text-right font-semibold whitespace-nowrap">{euroExacto(g.importe)}</td>
                      <td className="text-[12px]">
                        {g.archivo ? (
                          <span className="text-[var(--tone-green)]">✓ {g.archivo}</span>
                        ) : (
                          <div className="flex flex-col gap-1">
                            {g.notas && (
                              <span className="text-[var(--tone-rose)]" title={g.notas}>⚠ No subida</span>
                            )}
                            <Link href={`/gastos/${g.id}/foto`} className="text-[var(--brand-teal-dark)] hover:underline">
                              + Subir foto
                            </Link>
                          </div>
                        )}
                      </td>
                      <td>
                        <Badge variant={g.estado === "PAGADO" ? "green" : "amber"}>
                          {g.estado === "PAGADO" ? "Pagado" : "Pendiente"}
                        </Badge>
                      </td>
                      <td className="text-right whitespace-nowrap">
                        <GastoToggle id={g.id} pagado={g.estado === "PAGADO"} />
                        <div className="mt-1 text-right">
                          <GastoBorrar id={g.id} etiqueta={g.proveedor ?? g.concepto} />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Panel>
    </Page>
  );
}
