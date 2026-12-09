import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { tokenRegioesValido } from "@/lib/territorio/linkPublico";
import RegioesView from "./RegioesView";

export const metadata: Metadata = { title: "Regiões disponíveis | Franquia Smarter", robots: { index: false, follow: false, nocache: true } };
export const dynamic = "force-dynamic";

export default async function RegioesPage({ params }: { params: { token: string } }) {
  if (!(await tokenRegioesValido(params.token))) notFound();
  return <RegioesView token={params.token} />;
}
