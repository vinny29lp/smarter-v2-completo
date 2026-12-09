import type { Metadata } from "next";
import { CadastroForm } from "./[token]/CadastroForm";

export const metadata: Metadata = { title: "Cadastro de fechamento | Franquia Smarter", robots: { index: false, follow: false } };

/** Cadastro de fechamento livre: não exige estar no CRM; ao enviar, o candidato entra direto no fluxo de contrato. */
export default function CadastroLivrePage() {
  return <CadastroForm inicial={{ nome: "", email: "", telefone: "", cidade: "", uf: "" }} />;
}
