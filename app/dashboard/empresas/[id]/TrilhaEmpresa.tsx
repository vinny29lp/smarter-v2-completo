import { Card } from "@/components/ui/Card";
import { trilhaEmpresa, type DadosTrilhaEmpresa } from "@/lib/empresas/trilha";

/** Checklist da empresa (do cadastro ao 1º estagiário), visível para a unidade na ficha da empresa. */
export function TrilhaEmpresa({ dados }: { dados: DadosTrilhaEmpresa }) {
  const t = trilhaEmpresa(dados);
  return (
    <Card className="p-5 mb-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h3 className="text-sm font-bold text-slate-700">Trilha da empresa</h3>
        <span className="text-xs font-semibold text-slate-500">{t.feitas} de {t.total} etapas · {t.percentual}%</span>
      </div>
      <div className="h-2 rounded-full bg-slate-100 overflow-hidden mb-4"><div className="h-full bg-emerald-500" style={{ width: `${t.percentual}%` }} /></div>
      <ol className="space-y-2">
        {t.etapas.map((e, i) => {
          const atual = t.proxima?.chave === e.chave;
          return (
            <li key={e.chave} className={`flex gap-3 rounded-lg p-2.5 text-sm ${atual ? "bg-amber-50 border border-amber-200" : ""}`}>
              <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${e.feita ? "bg-emerald-500 text-white" : atual ? "bg-amber-400 text-white" : "bg-slate-200 text-slate-500"}`}>{e.feita ? "✓" : i + 1}</span>
              <div>
                <p className={`font-semibold ${e.feita ? "text-slate-500" : "text-slate-800"}`}>{e.titulo}</p>
                {atual && <p className="text-xs text-slate-600 mt-0.5">Próximo passo: {e.dica}</p>}
              </div>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
