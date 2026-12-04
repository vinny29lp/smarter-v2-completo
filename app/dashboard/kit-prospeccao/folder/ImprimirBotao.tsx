"use client";
export function ImprimirBotao() {
  return <button type="button" onClick={() => window.print()} style={{ background: "#0f2a5e", color: "#fff", border: 0, borderRadius: 8, padding: "10px 18px", fontWeight: 700, cursor: "pointer" }}>Imprimir / Salvar como PDF</button>;
}
